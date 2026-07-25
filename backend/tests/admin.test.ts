import { describe, expect, test } from "vitest";
import { Shows } from "../src/catalogue/shows.ts";
import { adminJobs } from "../src/jobs/admin.ts";
import { harness } from "./support/harness.ts";

const h = harness();

const admin = () => h.jobRuntime(adminJobs);

const FEED = "https://example.test/historia/feed.xml";

const browse = async (query: string) => {
  const response = await h.api.inject({ method: "GET", url: `/shows?${query}` });
  return response.json() as { shows: Array<{ id: string; title: string; category: string }> };
};

describe("adding a Show by Source", () => {
  test("a Show can be added by an RSS feed URL", async () => {
    const jobs = await admin();

    const added = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: FEED,
      title: "Historia de España",
    });

    expect(added).toMatchObject({ created: true });
  });

  test("a Show can be added by a YouTube channel ID", async () => {
    const jobs = await admin();

    const added = await jobs.run("add-show", {
      platform: "youtube_channel",
      identity: "UCabcdefghijklmnopqrstuv",
      title: "Historia en vídeo",
    });

    expect(added).toMatchObject({ created: true });
  });

  test("adding the same Source twice yields one Show", async () => {
    const jobs = await admin();

    const first = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: FEED,
      title: "Historia de España",
    });
    const second = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: FEED,
      title: "Historia de España, added again",
    });

    expect(first).toMatchObject({ created: true });
    expect(second).toEqual({ created: false, id: first.id });
  });

  test("a second sighting does not overwrite a correction already made", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });
    await jobs.run("set-show-category", { ...source, category: "History" });

    // The same feed arrives again, as it would from the next weekly dump.
    await jobs.run("add-show", { ...source, title: "Whatever the dump calls it" });

    const { shows } = await browse("targetLanguage=es");
    expect(shows.map((show) => show.title)).toEqual(["Historia de España"]);
  });
});

describe("the admin path bypasses discovery, not the Published gate", () => {
  test("a manually added Show is not Published until it has a language and a Category", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    expect((await browse("targetLanguage=es")).shows).toEqual([]);

    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });
    expect((await browse("targetLanguage=es")).shows).toEqual([]);

    await jobs.run("set-show-category", { ...source, category: "History" });
    expect((await browse("targetLanguage=es")).shows.map((show) => show.title)).toEqual([
      "Historia de España",
    ]);
  });
});

describe("durable rejection", () => {
  test("a rejected Show is withheld from the catalogue and records why", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });
    await jobs.run("set-show-category", { ...source, category: "History" });
    expect((await browse("targetLanguage=es")).shows).toHaveLength(1);

    await jobs.run("reject-show", { ...source, reason: "unreachable" });

    expect((await browse("targetLanguage=es")).shows).toEqual([]);
    expect(await jobs.run("known-rejection", source)).toEqual({ reason: "unreachable" });
  });

  test("a known reject is skipped by a later Sweep without re-evaluation", async () => {
    const jobs = await admin();
    const source = { platform: "youtube_channel", identity: "UCknownreject00000000000" } as const;

    await jobs.run("add-show", { ...source, title: "Spam channel" });
    await jobs.run("reject-show", { ...source, reason: "language_unconfirmed" });

    // What a Sweep asks before paying for a verdict again.
    expect(await jobs.run("known-rejection", source)).toEqual({
      reason: "language_unconfirmed",
    });
  });

  test("a Show never rejected reports no rejection", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;
    await jobs.run("add-show", { ...source, title: "Historia de España" });

    expect(await jobs.run("known-rejection", source)).toEqual({ reason: null });
  });

  test("a Show that becomes reachable again returns with its history intact", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });
    await jobs.run("set-show-category", { ...source, category: "History" });
    const published = (await browse("targetLanguage=es")).shows[0];

    await jobs.run("reject-show", { ...source, reason: "unreachable" });
    expect((await browse("targetLanguage=es")).shows).toEqual([]);

    await jobs.run("restore-show", source);

    // The same row, with the same id — a status flip, not a fresh discovery.
    expect((await browse("targetLanguage=es")).shows[0]).toMatchObject({
      id: published?.id,
      title: "Historia de España",
      category: "History",
    });
  });
});

describe("a manual Category is durable", () => {
  test("a manually set Category is marked so the Classifier cannot clobber it", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });

    const outcome = await jobs.run("set-show-category", { ...source, category: "History" });

    expect(outcome).toMatchObject({ category: "History", categorySource: "manual" });
    expect((await browse("targetLanguage=es")).shows[0]).toMatchObject({ category: "History" });
  });

  // The Classifier itself is #10. What #4 owes it is a write path that cannot
  // undo a correction, so these drive that path directly.
  test("a derived Category cannot overwrite one set by hand", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });
    await jobs.run("set-show-category", { ...source, category: "History" });

    const verdict = await new Shows(h.db).setCategoryDerived(source, "Society & Culture");

    expect(verdict).toEqual({ applied: false });
    expect((await browse("targetLanguage=es")).shows[0]).toMatchObject({ category: "History" });
  });

  test("a derived Category does apply where no human has set one", async () => {
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });

    const verdict = await new Shows(h.db).setCategoryDerived(source, "History");

    expect(verdict).toEqual({ applied: true });
    expect((await browse("targetLanguage=es")).shows[0]).toMatchObject({ category: "History" });
  });
});

describe("one row per Source, whatever spelling it arrives in", () => {
  // The dump, the poll and the admin path will each offer the same feed spelled
  // slightly differently. Each must resolve to the Show already there (ADR-0004).
  test.each([
    ["a trailing slash", "https://example.test/historia/feed.xml/"],
    ["a http scheme", "http://example.test/historia/feed.xml"],
    ["an upper-case host", "https://EXAMPLE.test/historia/feed.xml"],
    ["surrounding whitespace", "  https://example.test/historia/feed.xml  "],
    ["a default port", "https://example.test:443/historia/feed.xml"],
    ["a fragment", "https://example.test/historia/feed.xml#latest"],
  ])("the same feed differing only by %s is one Show", async (_difference, variant) => {
    const jobs = await admin();

    const first = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: FEED,
      title: "Historia de España",
    });
    const second = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: variant,
      title: "Historia de España, spelled differently",
    });

    expect(second).toEqual({ created: false, id: first.id });
  });

  test("a genuinely different feed on the same host is a different Show", async () => {
    const jobs = await admin();

    const first = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: FEED,
      title: "Historia de España",
    });
    const second = await jobs.run("add-show", {
      platform: "podcast_rss",
      identity: "https://example.test/ciencia/feed.xml",
      title: "Ciencia en español",
    });

    expect(second).toMatchObject({ created: true });
    expect(second.id).not.toBe(first.id);
  });

  test("a YouTube channel ID keeps its case, since it is case-sensitive", async () => {
    const jobs = await admin();

    const first = await jobs.run("add-show", {
      platform: "youtube_channel",
      identity: "UCabcdefghijklmnopqrstuv",
      title: "Historia en vídeo",
    });
    const second = await jobs.run("add-show", {
      platform: "youtube_channel",
      identity: "ucABCDEFGHIJKLMNOPQRSTUV",
      title: "A different channel entirely",
    });

    expect(second).toMatchObject({ created: true });
    expect(second.id).not.toBe(first.id);
  });
});

describe("recovering a Show", () => {
  test("restoring a Show clears the unreachable clock, so one later failure cannot unpublish it", async () => {
    // ADR-0006 requires first_failed_at to be cleared on any success, so the
    // three-month window always measures *continuous* failure.
    const jobs = await admin();
    const source = { platform: "podcast_rss", identity: FEED } as const;

    await jobs.run("add-show", { ...source, title: "Historia de España" });
    await jobs.run("confirm-show-language", { ...source, targetLanguage: "es" });
    await jobs.run("set-show-category", { ...source, category: "History" });

    // Four months of continuous failure, then a recovery.
    await h.db.query("UPDATE shows SET first_failed_at = now() - interval '4 months'");
    await jobs.run("reject-show", { ...source, reason: "unreachable" });
    await jobs.run("restore-show", source);

    // Asserted against the column, not the API: the clock is not something a
    // learner-facing response exposes, and the job that reads it is #14. A
    // justified exception, like "the audio fake was never called" — the point is
    // that no state survives recovery that would unpublish the Show later.
    const { rows } = await h.db.query<{ first_failed_at: Date | null }>(
      "SELECT first_failed_at FROM shows",
    );
    expect(rows[0]?.first_failed_at).toBeNull();
    expect((await browse("targetLanguage=es")).shows).toHaveLength(1);
  });
});
