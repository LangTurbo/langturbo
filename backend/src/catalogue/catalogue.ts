import type { Database } from "../db/pool.ts";
import type { Category } from "../domain/categories.ts";
import type { SupportedLanguage } from "../domain/supported-languages.ts";
import type { SourcePlatform } from "./shows.ts";

/**
 * A Show as a learner sees it.
 *
 * `medium` is derived from the Source platform so a client can tell audio from
 * video before opening a Show, without knowing our platform vocabulary.
 */
export type CatalogueShow = {
  id: string;
  title: string;
  description: string | null;
  artworkUrl: string | null;
  medium: "audio" | "video";
  source: { platform: SourcePlatform; identity: string; url: string | null };
  targetLanguage: SupportedLanguage;
  category: Category;
  subcategory: string | null;
  accent: string | null;
  popularity: number;
  lastCheckedAt: string | null;
};

export type BrowseQuery = {
  targetLanguage: SupportedLanguage;
  category?: Category;
  limit: number;
  cursor?: Cursor;
};

export type Page<T> = {
  shows: T[];
  nextCursor: string | null;
};

/**
 * The only read path onto the catalogue.
 *
 * Every learner-facing query goes through here, and every one of them reads
 * from `published_shows` rather than `shows`. ADR-0004 calls a missing Published
 * filter the likely way spam and dead feeds leak into the catalogue, so the
 * filter is not something an endpoint can forget to apply.
 */
export class Catalogue {
  constructor(private readonly db: Database) {}

  /**
   * Published Shows in one target language, most popular first.
   *
   * Podcasts and YouTube channels interleave, because Popularity is a
   * within-source percentile and therefore already comparable (ADR-0002).
   */
  async browse(query: BrowseQuery): Promise<Page<CatalogueShow>> {
    const params: unknown[] = [query.targetLanguage];
    const conditions = ["confirmed_language = $1"];

    if (query.category !== undefined) {
      params.push(query.category);
      conditions.push(`category = $${params.length}`);
    }

    // Keyset pagination over (popularity, id): Popularity percentiles are
    // recomputed as the catalogue grows, so rows reorder between requests and an
    // offset would duplicate and skip rows for every concurrent write (ADR-0002).
    // A Show whose Popularity crosses the cursor mid-walk can still drift; that
    // is accepted and bounded, see ADR-0011.
    if (query.cursor) {
      params.push(query.cursor.popularity, query.cursor.id);
      conditions.push(`(popularity, id) < ($${params.length - 1}::numeric, $${params.length}::uuid)`);
    }

    // One row beyond the page, to learn whether another page exists without a
    // second count query.
    params.push(query.limit + 1);

    const { rows } = await this.db.query<ShowRow>(
      `SELECT id, source_platform, source_identity, title, description, artwork_url, source_url,
              confirmed_language, category, subcategory, accent, popularity, last_checked_at
         FROM published_shows
        WHERE ${conditions.join(" AND ")}
        ORDER BY popularity DESC, id DESC
        LIMIT $${params.length}`,
      params,
    );

    return toPage(rows, query.limit);
  }
}

export type Cursor = { popularity: number; id: string };

/**
 * The cursor is opaque to clients: base64url over the ordering key. Encoding it
 * keeps `(popularity, id)` an implementation detail we can change later without
 * breaking a client that stored one.
 */
export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.popularity}:${cursor.id}`, "utf8").toString("base64url");
}

export function decodeCursor(raw: string): Cursor | null {
  const decoded = Buffer.from(raw, "base64url").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator < 1) return null;
  const popularity = Number(decoded.slice(0, separator));
  const id = decoded.slice(separator + 1);
  if (!Number.isFinite(popularity)) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { popularity, id };
}

type ShowRow = {
  id: string;
  source_platform: SourcePlatform;
  source_identity: string;
  title: string;
  description: string | null;
  artwork_url: string | null;
  source_url: string | null;
  confirmed_language: SupportedLanguage;
  category: Category;
  subcategory: string | null;
  accent: string | null;
  popularity: number;
  last_checked_at: Date | null;
};

function toPage(rows: ShowRow[], limit: number): Page<CatalogueShow> {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page.at(-1);
  return {
    shows: page.map(toCatalogueShow),
    nextCursor:
      hasMore && last ? encodeCursor({ popularity: last.popularity, id: last.id }) : null,
  };
}

function toCatalogueShow(row: ShowRow): CatalogueShow {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    artworkUrl: row.artwork_url,
    medium: row.source_platform === "youtube_channel" ? "video" : "audio",
    source: {
      platform: row.source_platform,
      identity: row.source_identity,
      url: row.source_url,
    },
    targetLanguage: row.confirmed_language,
    category: row.category,
    subcategory: row.subcategory,
    accent: row.accent,
    popularity: row.popularity,
    lastCheckedAt: row.last_checked_at?.toISOString() ?? null,
  };
}
