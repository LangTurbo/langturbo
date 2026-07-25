import { PgBoss } from "pg-boss";
import type { Database } from "../db/pool.ts";
import type { Logger } from "../logger.ts";
import type { JobContext, JobData, JobRegistry, JobResult } from "./registry.ts";

/** pg-boss keeps its tables out of the catalogue's way. */
export const JOBS_SCHEMA = "jobs";

const DEFAULT_RETRY_LIMIT = 3;

export type JobRuntimeOptions<R extends JobRegistry> = {
  db: Database;
  connectionString: string;
  jobs: R;
  logger: Logger;
};

/**
 * The jobs runtime: one queue on the catalogue's own Postgres (ADR-0009).
 *
 * A job is reachable three ways, and all three run the *same* function:
 *   - `run()` — in-process, awaited. How the CLI and the tests invoke a job, so
 *     neither waits on wall-clock scheduling.
 *   - `enqueue()` — queued through pg-boss, picked up by a worker. Survives a
 *     restart because the queue is a table.
 *   - a cron schedule — fired by pg-boss, so exactly once across replicas.
 */
export class JobRuntime<R extends JobRegistry> {
  private readonly db: Database;
  private readonly jobs: R;
  private readonly logger: Logger;
  private readonly boss: PgBoss;
  private started = false;
  private working = false;

  constructor(options: JobRuntimeOptions<R>) {
    this.db = options.db;
    this.jobs = options.jobs;
    this.logger = options.logger;
    this.boss = new PgBoss({ connectionString: options.connectionString, schema: JOBS_SCHEMA });
  }

  get jobNames(): Array<keyof R & string> {
    return Object.keys(this.jobs) as Array<keyof R & string>;
  }

  /**
   * Runs a job now, in this process, and returns what it returned.
   *
   * Failures propagate to the caller rather than being retried — an operator
   * running a job by hand wants the error, and a test wants the assertion.
   */
  async run<N extends keyof R & string>(
    name: N,
    ...[data]: JobData<R, N> extends void | undefined ? [] : [JobData<R, N>]
  ): Promise<JobResult<R, N>> {
    return (await this.invoke(name, data, {
      runId: crypto.randomUUID(),
      trigger: "direct",
    })) as JobResult<R, N>;
  }

  /**
   * Runs a job's handler with the logging and timing every run gets, whether it
   * was invoked by hand or picked off the queue. An operator should be able to
   * read what a run did without querying the database.
   */
  private async invoke(
    name: keyof R & string,
    data: unknown,
    run: { runId: string; trigger: "direct" | "queue" },
  ): Promise<unknown> {
    const definition = this.definitionFor(name);
    const log = this.logger.child({ job: name, run: run.runId, trigger: run.trigger });
    const startedAt = performance.now();

    log.info("job started");
    try {
      const result = await definition.run({ db: this.db, log } satisfies JobContext, data as never);
      log.info({ ms: Math.round(performance.now() - startedAt), result }, "job finished");
      return result;
    } catch (error) {
      log.error({ ms: Math.round(performance.now() - startedAt), err: error }, "job failed");
      throw error;
    }
  }

  /** Queues a job for a worker to pick up. Returns pg-boss's job id. */
  async enqueue<N extends keyof R & string>(
    name: N,
    ...[data]: JobData<R, N> extends void | undefined ? [] : [JobData<R, N>]
  ): Promise<string> {
    await this.start();
    const id = await this.boss.send(name, (data ?? {}) as object);
    if (!id) {
      throw new Error(`Job ${name} was not queued — pg-boss returned no id.`);
    }
    this.logger.info({ job: name, queued: id }, "job queued");
    return id;
  }

  /**
   * Connects to pg-boss and ensures a queue exists per job. Idempotent.
   *
   * The retry policy is set on the *queue*, not on each send, so that work
   * arriving by any route — `enqueue`, a cron firing, or a future path that
   * bypasses both — retries with backoff rather than silently taking pg-boss's
   * defaults.
   */
  async start(): Promise<void> {
    if (this.started) return;
    await this.boss.start();
    for (const name of this.jobNames) {
      await this.boss.createQueue(name, this.retryPolicyFor(name));
    }
    this.started = true;
  }

  private retryPolicyFor(name: keyof R & string) {
    return {
      retryLimit: this.definitionFor(name).retryLimit ?? DEFAULT_RETRY_LIMIT,
      retryDelay: 1,
      retryBackoff: true,
    };
  }

  /**
   * Starts consuming queued work and registers every cron schedule.
   *
   * Scheduling lives in pg-boss rather than in this process, so N replicas of
   * the jobs role fire a scheduled job once between them, not once each.
   */
  async work(): Promise<void> {
    await this.start();
    if (this.working) return;

    for (const name of this.jobNames) {
      const definition = this.definitionFor(name);
      await this.boss.work(name, { batchSize: 1 }, async ([job]) => {
        if (!job) return;
        // Failures propagate, so pg-boss records them and retries with backoff.
        return this.invoke(name, job.data, { runId: job.id, trigger: "queue" });
      });

      if (definition.schedule) {
        await this.boss.schedule(name, definition.schedule);
        this.logger.info({ job: name, cron: definition.schedule }, "job scheduled");
      }
    }
    this.working = true;
  }

  /**
   * The cron schedules currently registered, as the queue holds them.
   *
   * Schedules live in a table keyed by job name, which is what makes a scheduled
   * job fire once across every replica rather than once per replica.
   */
  async schedules(): Promise<Array<{ name: string; cron: string }>> {
    await this.start();
    const registered = await this.boss.getSchedules();
    return registered.map((schedule) => ({ name: schedule.name, cron: schedule.cron }));
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    // Graceful: let a job in flight finish rather than killing it mid-run.
    await this.boss.stop({ graceful: true, close: true });
    this.started = false;
    this.working = false;
  }

  private definitionFor<N extends keyof R & string>(name: N): R[N] {
    const definition = this.jobs[name];
    if (!definition) {
      throw new Error(
        `Unknown job "${name}". Known jobs: ${this.jobNames.sort().join(", ") || "none"}.`,
      );
    }
    return definition;
  }
}
