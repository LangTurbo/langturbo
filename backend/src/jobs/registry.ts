import type { Database } from "../db/pool.ts";
import type { Logger } from "../logger.ts";

/**
 * What a job is handed when it runs.
 *
 * A job reaches the database and the outside world only through here, so the
 * same entry point serves a CLI invocation, a queued run, and a test.
 */
export type JobContext = {
  readonly db: Database;
  /** Already tagged with the job name and run id, so a job just logs. */
  readonly log: Logger;
};

export type JobHandler<Data, Result> = (context: JobContext, data: Data) => Promise<Result>;

export type JobDefinition<Data = void, Result = unknown> = {
  /**
   * A cron expression, when this job should also run on a schedule. Scheduling
   * is pg-boss's, not an in-process timer: an in-process scheduler would fire
   * once per replica and double-spend YouTube quota (ADR-0009).
   */
  readonly schedule?: string;
  /** How many times a failed run is retried, with exponential backoff. */
  readonly retryLimit?: number;
  readonly run: JobHandler<Data, Result>;
};

/**
 * Declares a job. A thin identity function that pins `Data` and `Result` so a
 * caller of `run()` gets the job's own argument and return types.
 */
export function defineJob<Data = void, Result = unknown>(
  definition: JobDefinition<Data, Result>,
): JobDefinition<Data, Result> {
  return definition;
}

export type JobRegistry = Record<string, JobDefinition<never, unknown>>;

/** The data a given job in a registry takes. */
export type JobData<R extends JobRegistry, N extends keyof R> =
  R[N] extends JobDefinition<infer D, unknown> ? D : never;

/** What a given job in a registry returns. */
export type JobResult<R extends JobRegistry, N extends keyof R> =
  R[N] extends JobDefinition<never, infer Result> ? Result : never;
