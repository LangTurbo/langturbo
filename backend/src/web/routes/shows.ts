import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Catalogue, type Cursor, decodeCursor } from "../../catalogue/catalogue.ts";
import { CATEGORIES } from "../../domain/categories.ts";
import { SUPPORTED_LANGUAGES } from "../../domain/supported-languages.ts";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

/**
 * Target language is required, not an optional filter — no view of the catalogue
 * ever spans languages (ADR-0007).
 */
const browseQuery = z.object({
  targetLanguage: z.enum(SUPPORTED_LANGUAGES),
  category: z.enum(CATEGORIES).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
  cursor: z.string().optional(),
});

export async function registerShowRoutes(app: FastifyInstance): Promise<void> {
  const catalogue = new Catalogue(app.db);

  app.get("/shows", async (request, reply) => {
    const parsed = browseQuery.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "invalid_query",
        message:
          "A targetLanguage is required, and must be one of the Supported languages.",
        issues: parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "query",
          message: issue.message,
        })),
      });
    }

    const { targetLanguage, category, limit, cursor: rawCursor } = parsed.data;

    let cursor: Cursor | undefined;
    if (rawCursor !== undefined) {
      const decoded = decodeCursor(rawCursor);
      if (decoded === null) {
        return reply.code(400).send({
          error: "invalid_cursor",
          message: "The cursor is not one this API issued.",
        });
      }
      cursor = decoded;
    }

    const page = await catalogue.browse({ targetLanguage, category, limit, cursor });
    return reply.send(page);
  });
}
