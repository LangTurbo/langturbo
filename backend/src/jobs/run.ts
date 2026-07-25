/**
 * Runs one job by name against the configured database, and exits.
 *
 * `npm run job -- <job-name> ['{"json":"data"}']`
 *
 * This is the operator's way to develop and debug one job at a time (ADR-0009),
 * and it runs the job directly rather than queueing it, so the exit code and the
 * logs belong to the run itself.
 */
import { createJobRuntime } from "./create.ts";

const [name, rawData] = process.argv.slice(2);
const { runtime, db, logger } = createJobRuntime();

if (!name) {
  logger.error(
    { jobs: runtime.jobNames.sort() },
    "a job name is required: npm run job -- <job-name> ['<json-data>']",
  );
  await db.end();
  process.exit(2);
}

let data: unknown;
if (rawData !== undefined) {
  try {
    data = JSON.parse(rawData);
  } catch (error) {
    logger.error({ err: error, rawData }, "job data must be valid JSON");
    await db.end();
    process.exit(2);
  }
}

try {
  // The registry is typed per job; from the command line the name and data are
  // strings, so this call is the one place they cross into the typed world.
  await (runtime.run as (name: string, data?: unknown) => Promise<unknown>)(name, data);
  process.exitCode = 0;
} catch {
  // JobRuntime.run has already logged the failure with its context.
  process.exitCode = 1;
} finally {
  await runtime.stop();
  await db.end();
}
