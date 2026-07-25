-- The catalogue: one Show per Source, for the Show's whole life (ADR-0004).
--
-- PGroonga is loaded here rather than left to the image, so a fresh database is
-- searchable without an out-of-band step (ADR-0007).
CREATE EXTENSION IF NOT EXISTS pgroonga;

-- Where a Show's content comes from. The *kind* of Source; the identity that
-- pairs with it is `source_identity`.
CREATE TYPE source_platform AS ENUM ('podcast_rss', 'youtube_channel');

-- Which signal established a Show's Confirmed language, recorded so detection
-- can be audited and improved later (ADR-0005).
CREATE TYPE language_signal AS ENUM ('declared_and_text', 'audio', 'manual');

-- Who decided a Show's Category. A 'manual' decision is never clobbered by the
-- Classifier (ADR-0001).
CREATE TYPE category_source AS ENUM ('classifier', 'manual');

-- Why a Show is not Published, recorded per Show so that a later improvement to
-- one filter reveals exactly which Shows deserve another look.
CREATE TYPE rejection_reason AS ENUM ('unreachable', 'language_unconfirmed', 'manual');

CREATE TABLE shows (
  id                    uuid            PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Source: the platform plus the platform-specific identity used to reach it.
  -- Unique together — one row per Source for life (ADR-0004).
  source_platform       source_platform NOT NULL,
  source_identity       text            NOT NULL,

  -- Presentation metadata, so a client can render a Show without a second
  -- lookup.
  title                 text            NOT NULL,
  description           text,
  artwork_url           text,
  source_url            text,

  -- Language. `declared_language` is what the Source claimed and is untrusted, so
  -- it is deliberately unconstrained — a source may declare any nonsense.
  -- `confirmed_language` is what our own detection established, and is the gate
  -- into the catalogue (ADR-0005).
  --
  -- Neither is a Postgres enum. The Supported languages and the Category
  -- taxonomy are vendored in TypeScript (ADR-0010, ADR-0001), and repeating
  -- either list here would create a second copy to keep in step; both are
  -- enforced at every write path instead.
  declared_language     text,
  confirmed_language    text,
  language_signal       language_signal,

  -- Category. Always derived by our Classifier, never taken from what a source
  -- declared about itself (ADR-0001). `subcategory` may be stored when a source
  -- volunteers one, but it is not a browse axis.
  category              text,
  category_source       category_source,
  subcategory           text,

  -- The regional variety of the target language. Optional, displayed when
  -- known, never a browse axis. Nothing populates it yet.
  accent                text,

  -- A percentile standing among Shows of this Show's own source kind, so that
  -- podcasts and YouTube channels can interleave in one meaningful order
  -- (ADR-0002). Computing it is out of scope; ordering by it is not, so until
  -- it is computed every Show shares the default and ordering falls back to a
  -- stable arbitrary order.
  popularity            numeric(6, 5)   NOT NULL DEFAULT 0,

  -- Reachability — the only health property tracked. Publishing cadence is
  -- deliberately not tracked (ADR-0006). `first_failed_at` is cleared on any
  -- success so the three-month clock measures *continuous* failure; a single
  -- failure therefore never unpublishes a Show.
  last_checked_at       timestamptz,
  first_failed_at       timestamptz,

  rejection_reason      rejection_reason,

  created_at            timestamptz     NOT NULL DEFAULT now(),
  updated_at            timestamptz     NOT NULL DEFAULT now(),

  -- The lifecycle status, *derived* rather than assigned. Published is reached
  -- automatically once language is confirmed and a Category exists; no human
  -- approves a Show, a human only ever corrects one. Generating it means the
  -- Published gate cannot drift out of step with its preconditions (ADR-0004).
  status                text            NOT NULL GENERATED ALWAYS AS (
    CASE
      WHEN rejection_reason IS NOT NULL                            THEN 'rejected'
      WHEN confirmed_language IS NOT NULL AND category IS NOT NULL  THEN 'published'
      ELSE 'discovered'
    END
  ) STORED,

  CONSTRAINT shows_source_identity_not_blank
    CHECK (length(btrim(source_identity)) > 0),
  CONSTRAINT shows_title_not_blank
    CHECK (length(btrim(title)) > 0),
  CONSTRAINT shows_popularity_is_a_percentile
    CHECK (popularity >= 0 AND popularity <= 1),
  CONSTRAINT shows_category_source_accompanies_category
    CHECK ((category IS NULL) = (category_source IS NULL)),
  CONSTRAINT shows_language_signal_accompanies_confirmed_language
    CHECK ((confirmed_language IS NULL) = (language_signal IS NULL))
);

-- One row per Source, for life.
CREATE UNIQUE INDEX shows_source_key ON shows (source_platform, source_identity);

-- The browse query: Published Shows in one target language, most popular first,
-- paged by cursor over (popularity, id) (ADR-0002).
CREATE INDEX shows_browse
  ON shows (confirmed_language, popularity DESC, id DESC)
  WHERE status = 'published';

-- Language confirmation must be able to find the Shows still awaiting it.
CREATE INDEX shows_awaiting_pipeline ON shows (status);

-- The only relation a learner-facing read path may query. ADR-0004 flags a
-- missing Published filter as the likely way spam and dead feeds leak into the
-- catalogue, so the filter is applied once, here, instead of being repeated per
-- endpoint.
--
-- Columns are listed explicitly rather than `SELECT *`: a view over `*` freezes
-- its column list at creation, and being forced to add a column here is exactly
-- the right moment to ask whether learners should see it.
CREATE VIEW published_shows AS
  SELECT
    id,
    source_platform,
    source_identity,
    title,
    description,
    artwork_url,
    source_url,
    confirmed_language,
    category,
    subcategory,
    accent,
    popularity,
    last_checked_at
  FROM shows
  WHERE status = 'published';

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER shows_set_updated_at
  BEFORE UPDATE ON shows
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
