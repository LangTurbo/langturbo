/**
 * The `jobs` role: consumes queued work and runs every cron schedule.
 *
 * Built from the same image as the `web` role, with a different command
 * (ADR-0009).
 */
import { createJobRuntime } from "./create.ts";

const { runtime, db, logger } = createJobRuntime();

await runtime.work();
logger.info({ jobs: runtime.jobNames.sort() }, "jobs worker ready");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    logger.info({ signal }, "draining the jobs worker");
    void runtime
      .stop()
      .then(() => db.end())
      .then(() => process.exit(0));
  });
}
