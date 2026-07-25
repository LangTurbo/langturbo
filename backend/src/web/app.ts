import type { IncomingMessage, ServerResponse } from "node:http";
import Fastify, {
  type FastifyInstance,
  type FastifyTypeProviderDefault,
  type RawServerDefault,
} from "fastify";
import type { Database } from "../db/pool.ts";
import type { Logger } from "../logger.ts";
import { registerHealthRoutes } from "./routes/health.ts";
import { registerShowRoutes } from "./routes/shows.ts";

export type App = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse,
  Logger,
  FastifyTypeProviderDefault
>;

export type BuildAppOptions = {
  db: Database;
  logger: Logger;
};

export async function buildApp({ db, logger }: BuildAppOptions): Promise<App> {
  const app = Fastify({ loggerInstance: logger });

  app.decorate("db", db);

  await app.register(registerHealthRoutes);
  await app.register(registerShowRoutes);
  await app.ready();
  return app;
}

declare module "fastify" {
  interface FastifyInstance {
    db: Database;
  }
}
