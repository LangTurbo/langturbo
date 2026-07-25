import type { FastifyInstance } from "fastify";

/**
 * Readiness, so the deploy tool knows when a release is live. Reports ok only
 * when the catalogue database actually answers — a process that is up but
 * cannot reach Postgres serves nothing.
 */
export async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (_request, reply) => {
    try {
      await app.db.query("SELECT 1");
    } catch (error) {
      app.log.error({ err: error }, "health check could not reach the database");
      return reply.code(503).send({ status: "unavailable", database: "unreachable" });
    }
    return reply.send({ status: "ok", database: "ok" });
  });
}
