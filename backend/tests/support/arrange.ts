import type { Database } from "../../src/db/pool.ts";

/**
 * Inserts Shows directly, for *arranging* read-path tests only.
 *
 * The walking skeleton has no acquisition jobs yet, so hand-inserting is the
 * only way to arrange a catalogue. Once a job exists that can produce a Show,
 * prefer running it — the job entry point is the action seam.
 */
export type ShowFixture = {
  sourcePlatform?: "podcast_rss" | "youtube_channel";
  sourceIdentity?: string;
  title?: string;
  description?: string | null;
  artworkUrl?: string | null;
  sourceUrl?: string | null;
  declaredLanguage?: string | null;
  confirmedLanguage?: string | null;
  languageSignal?: "declared_and_text" | "audio" | "manual" | null;
  category?: string | null;
  categorySource?: "classifier" | "manual" | null;
  subcategory?: string | null;
  accent?: string | null;
  popularity?: number;
  lastCheckedAt?: Date | null;
  firstFailedAt?: Date | null;
  rejectionReason?: "unreachable" | "language_unconfirmed" | "manual" | null;
};

let sequence = 0;

/** A Show meeting every Published precondition, unless a field is overridden. */
export async function givenPublishedShow(db: Database, fixture: ShowFixture = {}): Promise<string> {
  return insertShow(db, {
    confirmedLanguage: "es",
    languageSignal: "declared_and_text",
    category: "History",
    categorySource: "classifier",
    ...fixture,
  });
}

export async function insertShow(db: Database, fixture: ShowFixture = {}): Promise<string> {
  sequence += 1;
  const platform = fixture.sourcePlatform ?? "podcast_rss";
  const identity =
    fixture.sourceIdentity ??
    (platform === "youtube_channel"
      ? `UC_test_channel_${sequence}`
      : `https://example.test/feed/${sequence}.xml`);

  const languageSignal =
    fixture.languageSignal === undefined
      ? fixture.confirmedLanguage
        ? "declared_and_text"
        : null
      : fixture.languageSignal;
  const categorySource =
    fixture.categorySource === undefined
      ? fixture.category
        ? "classifier"
        : null
      : fixture.categorySource;

  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO shows (
       source_platform, source_identity, title, description, artwork_url, source_url,
       declared_language, confirmed_language, language_signal,
       category, category_source, subcategory,
       accent, popularity, last_checked_at, first_failed_at, rejection_reason
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     RETURNING id`,
    [
      platform,
      identity,
      fixture.title ?? `Test Show ${sequence}`,
      fixture.description ?? null,
      fixture.artworkUrl ?? null,
      fixture.sourceUrl ?? null,
      fixture.declaredLanguage ?? null,
      fixture.confirmedLanguage ?? null,
      languageSignal,
      fixture.category ?? null,
      categorySource,
      fixture.subcategory ?? null,
      fixture.accent ?? null,
      fixture.popularity ?? 0,
      fixture.lastCheckedAt ?? null,
      fixture.firstFailedAt ?? null,
      fixture.rejectionReason ?? null,
    ],
  );
  const id = rows[0]?.id;
  if (!id) throw new Error("fixture insert returned no Show id");
  return id;
}
