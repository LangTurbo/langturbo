import pg from "pg";
import { afterAll, beforeEach } from "vitest";
import { createPool, type Database } from "../../src/db/pool.ts";
import { buildApp } from "../../src/web/app.ts";
import pino from "pino";
import { silentLogger, type Logger } from "../../src/logger.ts";
import { adminUrl, databaseUrl, dropDatabase, quoteIdent, TEMPLATE_DATABASE } from "./global-setup.ts";
import type { App } from "../../src/web/app.ts";
import { JobRuntime } from "../../src/jobs/runtime.ts";
import type { JobRegistry } from "../../src/jobs/registry.ts";

let counter = 0;

export type Harness = {
  /** The HTTP API — the seam every test asserts through. */
  readonly api: App;
  /**
   * Direct database access, for *arranging* a test only. Never assert through
   * this: a test that queries the database is testing the schema rather than
   * the catalogue's behaviour.
   */
  readonly db: Database;
  /**
   * A jobs runtime bound to this file's database — the action seam. Jobs are the
   * only way to make ingestion happen, and they are invoked in-process so tests
   * don't wait on wall-clock scheduling.
   */
  jobRuntime<R extends JobRegistry>(
    jobs: R,
    options?: JobRuntimeHarnessOptions,
  ): Promise<JobRuntime<R>>;
};

export type JobRuntimeHarnessOptions = {
  /**
   * Collects the runtime's log lines as parsed objects. For the one case where
   * "an operator can see what the run did" is the behaviour under test.
   */
  collectLogs?: Array<Record<string, unknown>>;
};

/**
 * Gives the calling test file its own migrated PGroonga database and an HTTP API
 * bound to it, truncated between tests.
 */
export function harness(): Harness {
  const name = uniqueDatabaseName();
  let db!: Database;
  let api!: App;
  const runtimes: Array<JobRuntime<JobRegistry>> = [];

  const ready = (async () => {
    const admin = new pg.Client({ connectionString: adminUrl() });
    await admin.connect();
    try {
      await dropDatabase(admin, name);
      await admin.query(
        `CREATE DATABASE ${quoteIdent(name)} TEMPLATE ${quoteIdent(TEMPLATE_DATABASE)}`,
      );
    } finally {
      await admin.end();
    }
    db = createPool(databaseUrl(name));
    api = await buildApp({ db, logger: silentLogger });
  })();

  beforeEach(async () => {
    await ready;
    await db.query("TRUNCATE shows");
  });

  afterAll(async () => {
    await ready;
    for (const runtime of runtimes) {
      await runtime.stop();
    }
    await api.close();
    await db.end();
    const admin = new pg.Client({ connectionString: adminUrl() });
    await admin.connect();
    try {
      await dropDatabase(admin, name);
    } finally {
      await admin.end();
    }
  });

  return {
    get api() {
      return api;
    },
    get db() {
      return db;
    },
    async jobRuntime<R extends JobRegistry>(
      jobs: R,
      options: JobRuntimeHarnessOptions = {},
    ): Promise<JobRuntime<R>> {
      await ready;
      const runtime = new JobRuntime({
        db,
        connectionString: databaseUrl(name),
        jobs,
        logger: options.collectLogs ? capturingLogger(options.collectLogs) : silentLogger,
      });
      runtimes.push(runtime as unknown as JobRuntime<JobRegistry>);
      return runtime;
    },
  };
}

/** A real pino logger whose output is parsed into `sink` instead of stdout. */
function capturingLogger(sink: Array<Record<string, unknown>>): Logger {
  return pino(
    { level: "trace", base: undefined },
    {
      write(line: string) {
        sink.push(JSON.parse(line) as Record<string, unknown>);
      },
    },
  );
}

function uniqueDatabaseName(): string {
  counter += 1;
  return `langturbo_test_${process.pid}_${counter}`;
}
