import { loadConfig } from "../config.ts";
import { createPool, type Database } from "../db/pool.ts";
import { createLogger, type Logger } from "../logger.ts";
import { jobs, type Jobs } from "./index.ts";
import { JobRuntime } from "./runtime.ts";

/** Builds the runtime the CLI and the worker share. */
export function createJobRuntime(): {
  runtime: JobRuntime<Jobs>;
  db: Database;
  logger: Logger;
} {
  const config = loadConfig();
  const logger = createLogger(config.LOG_LEVEL);
  const db = createPool(config.DATABASE_URL);
  const runtime = new JobRuntime({
    db,
    connectionString: config.DATABASE_URL,
    jobs,
    logger,
  });
  return { runtime, db, logger };
}
