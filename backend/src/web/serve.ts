import { loadConfig } from "../config.ts";
import { createPool } from "../db/pool.ts";
import { createLogger } from "../logger.ts";
import { buildApp } from "./app.ts";

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const db = createPool(config.DATABASE_URL);
const app = await buildApp({ db, logger });

await app.listen({ port: config.PORT, host: "0.0.0.0" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    logger.info({ signal }, "shutting down the read API");
    void app
      .close()
      .then(() => db.end())
      .then(() => process.exit(0));
  });
}
