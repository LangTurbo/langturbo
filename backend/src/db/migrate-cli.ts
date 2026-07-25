import { loadConfig } from "../config.ts";
import { createLogger } from "../logger.ts";
import { migrate } from "./migrate.ts";
import { createPool } from "./pool.ts";

const config = loadConfig();
const log = createLogger(config.LOG_LEVEL);
const db = createPool(config.DATABASE_URL);

try {
  const ran = await migrate(db);
  log.info({ applied: ran, count: ran.length }, ran.length ? "migrations applied" : "schema up to date");
} finally {
  await db.end();
}
