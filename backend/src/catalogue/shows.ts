import type { Queryable } from "../db/pool.ts";

export type SourcePlatform = "podcast_rss" | "youtube_channel";

export type Source = {
  platform: SourcePlatform;
  identity: string;
};

/**
 * Puts a Source identity in the one form the catalogue stores it in.
 *
 * One row per Source for life (ADR-0004) is enforced by a unique index on the
 * identity, so it only holds if the same Source always spells itself the same
 * way. The dump, the recent-feeds poll and the admin path will all offer the
 * same feed with a different scheme, case, or trailing slash, and without this
 * they would each create a Show.
 *
 * Deliberately conservative: only differences that cannot change *which* Source
 * is meant are erased. Path case is significant to most servers, so it is left
 * alone; a query string can select the feed, so it is kept.
 */
export function normaliseSource(source: Source): Source {
  const identity = source.identity.trim();
  if (source.platform === "youtube_channel") {
    // A channel ID is case-sensitive and opaque — normalise whitespace only.
    return { platform: source.platform, identity };
  }

  try {
    const url = new URL(identity);
    // http and https reach the same feed; the scheme is not part of its identity.
    if (url.protocol === "http:") url.protocol = "https:";
    url.hostname = url.hostname.toLowerCase();
    if ((url.protocol === "https:" && url.port === "443") || url.port === "80") url.port = "";
    // A trailing slash on a path is the same resource; on the root it is canonical.
    if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
      url.pathname = url.pathname.replace(/\/+$/, "");
    }
    // A fragment is never sent to the server, so it cannot identify a feed.
    url.hash = "";
    return { platform: source.platform, identity: url.toString() };
  } catch {
    // Not a URL we can parse. Store what was given rather than guessing — a
    // malformed feed URL will fail the reachability check and be rejected there.
    return { platform: source.platform, identity };
  }
}

export type RejectionReason = "unreachable" | "language_unconfirmed" | "manual";

export type NewShow = {
  source: Source;
  title: string;
  description?: string | null;
  artworkUrl?: string | null;
  sourceUrl?: string | null;
  declaredLanguage?: string | null;
};

export type UpsertOutcome = {
  id: string;
  /** False when this Source was already known — one row per Source, for life. */
  created: boolean;
};

/**
 * Writes to the catalogue.
 *
 * Reads for learners go through `Catalogue`, which can only see Published Shows.
 * This is the write side, and it deliberately sees every Show whatever its
 * status: acquisition needs to recognise a Show it rejected months ago.
 */
export class Shows {
  constructor(private readonly db: Queryable) {}

  /**
   * Records a discovered Show, or recognises one already known.
   *
   * Every acquisition path funnels through here, so "the same Show arriving from
   * two places is one Show" is a property of the table rather than of each
   * caller's diligence (ADR-0004). A second sighting deliberately does not
   * overwrite what we know: a later Sweep's title should not clobber a
   * correction, and re-import must not undo a rejection.
   */
  async record(show: NewShow): Promise<UpsertOutcome> {
    const source = normaliseSource(show.source);
    const { rows } = await this.db.query<{ id: string }>(
      `INSERT INTO shows (
         source_platform, source_identity, title, description, artwork_url, source_url,
         declared_language
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (source_platform, source_identity) DO NOTHING
       RETURNING id`,
      [
        source.platform,
        source.identity,
        show.title,
        show.description ?? null,
        show.artworkUrl ?? null,
        show.sourceUrl ?? null,
        show.declaredLanguage ?? null,
      ],
    );

    const inserted = rows[0];
    if (inserted) return { id: inserted.id, created: true };

    const existing = await this.findBySource(source);
    if (!existing) {
      throw new Error(
        `Show for ${source.platform} ${source.identity} was neither inserted nor found.`,
      );
    }
    return { id: existing.id, created: false };
  }

  async findBySource(source: Source): Promise<{ id: string; status: ShowStatus } | null> {
    const rows = await this.selectBySource<{ id: string; status: ShowStatus }>(
      "id, status",
      source,
    );
    return rows[0] ?? null;
  }

  /**
   * Whether this Source has already been rejected, so a Sweep can skip it
   * without re-paying for the verdict (ADR-0004).
   */
  async rejectionFor(source: Source): Promise<RejectionReason | null> {
    const rows = await this.selectBySource<{ rejection_reason: RejectionReason | null }>(
      "rejection_reason",
      source,
    );
    return rows[0]?.rejection_reason ?? null;
  }

  /**
   * Records why a Show is not Published. Durable and keyed on Source identity,
   * with a reason, so that improving one filter later reveals exactly which
   * Shows deserve another look (ADR-0004).
   */
  async reject(source: Source, reason: RejectionReason): Promise<void> {
    await this.updateBySource("SET rejection_reason = $3", source, [reason], "reject");
  }

  /**
   * Clears a rejection, returning the Show to the catalogue.
   *
   * The unreachable clock is cleared with it: ADR-0006 requires `first_failed_at`
   * to be cleared on any success, so that the three-month window always measures
   * *continuous* failure. Leaving it set would unpublish a recovered Show the
   * moment it failed once more. Unpublishing was a status change and never a
   * delete, so the Show comes back with its history intact.
   */
  async clearRejection(source: Source): Promise<void> {
    await this.updateBySource(
      "SET rejection_reason = NULL, first_failed_at = NULL",
      source,
      [],
      "restore",
    );
  }

  /**
   * Sets a Category by hand. Marked `manual` so the Classifier can never clobber
   * it — a correction has to be durable to be worth making (ADR-0001).
   */
  async setCategoryByHand(
    source: Source,
    category: string,
    subcategory: string | null = null,
  ): Promise<void> {
    await this.updateBySource(
      `SET category = $3, category_source = 'manual',
           subcategory = COALESCE($4, subcategory)`,
      source,
      [category, subcategory],
      "give a Category",
    );
  }

  /**
   * Records the Classifier's verdict, with its confidence so weak
   * classifications can be found later (ADR-0008).
   *
   * A manually set Category is left alone — the `category_source = 'manual'`
   * guard is here, in the one write path the Classifier uses, so a correction
   * cannot be undone by the next classification run (ADR-0001). Returns whether
   * the verdict was applied.
   */
  async setCategoryDerived(source: Source, category: string): Promise<{ applied: boolean }> {
    const normalised = normaliseSource(source);
    const { rowCount } = await this.db.query(
      `UPDATE shows
          SET category = $3, category_source = 'classifier'
        WHERE source_platform = $1 AND source_identity = $2
          AND category_source IS DISTINCT FROM 'manual'`,
      [normalised.platform, normalised.identity, category],
    );
    return { applied: rowCount === 1 };
  }

  /**
   * Records a Confirmed language and the signal that established it (ADR-0005).
   */
  async confirmLanguage(
    source: Source,
    targetLanguage: string,
    signal: LanguageSignal,
  ): Promise<void> {
    await this.updateBySource(
      "SET confirmed_language = $3, language_signal = $4",
      source,
      [targetLanguage, signal],
      "confirm",
    );
  }

  private async selectBySource<Row extends object>(
    columns: string,
    source: Source,
  ): Promise<Row[]> {
    const normalised = normaliseSource(source);
    const { rows } = await this.db.query<Row>(
      `SELECT ${columns} FROM shows WHERE source_platform = $1 AND source_identity = $2`,
      [normalised.platform, normalised.identity],
    );
    return rows;
  }

  /**
   * Applies an update to the one Show with this Source, or fails saying so.
   *
   * Every write keys on the Source rather than an id, because the Source is the
   * identity acquisition knows a Show by. `$1` and `$2` are the Source; the
   * caller's own parameters start at `$3`.
   */
  private async updateBySource(
    assignments: string,
    source: Source,
    params: unknown[],
    attempted: string,
  ): Promise<void> {
    const normalised = normaliseSource(source);
    const { rowCount } = await this.db.query(
      `UPDATE shows ${assignments} WHERE source_platform = $1 AND source_identity = $2`,
      [normalised.platform, normalised.identity, ...params],
    );
    if (!rowCount) {
      throw new Error(
        `No Show for ${normalised.platform} ${normalised.identity} to ${attempted}.`,
      );
    }
  }
}

export type LanguageSignal = "declared_and_text" | "audio" | "manual";

export type ShowStatus = "discovered" | "published" | "rejected";
