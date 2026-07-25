import { expect, test } from "vitest";
import { harness } from "./support/harness.ts";
import { givenPublishedShow } from "./support/arrange.ts";

const h = harness();

type Page = { shows: Array<{ id: string; title: string }>; nextCursor: string | null };

const browse = async (query: string): Promise<Page> => {
  const response = await h.api.inject({ method: "GET", url: `/shows?${query}` });
  expect(response.statusCode).toBe(200);
  return response.json() as Page;
};

test("paging walks the whole catalogue without duplicates or skips", async () => {
  for (let i = 0; i < 7; i += 1) {
    await givenPublishedShow(h.db, { title: `Show ${i}`, popularity: i / 100 });
  }

  const seen: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page: Page = await browse(`targetLanguage=es&limit=2${cursor ? `&cursor=${cursor}` : ""}`);
    seen.push(...page.shows.map((show) => show.title));
    cursor = page.nextCursor;
    pages += 1;
    expect(pages).toBeLessThan(10); // a cursor that never terminates is a bug
  } while (cursor);

  expect(seen).toEqual(["Show 6", "Show 5", "Show 4", "Show 3", "Show 2", "Show 1", "Show 0"]);
  expect(new Set(seen).size).toBe(7);
});

test("Shows sharing a Popularity are paged without duplicates or skips", async () => {
  // Until Popularity is computed every Show shares the default, so the tie case
  // is the *normal* case rather than an edge case. The id in the cursor is what
  // keeps it total.
  for (let i = 0; i < 5; i += 1) {
    await givenPublishedShow(h.db, { title: `Untied ${i}`, popularity: 0 });
  }

  const first = await browse("targetLanguage=es&limit=2");
  const second = await browse(`targetLanguage=es&limit=2&cursor=${first.nextCursor}`);
  const third = await browse(`targetLanguage=es&limit=2&cursor=${second.nextCursor}`);

  const seen = [...first.shows, ...second.shows, ...third.shows].map((show) => show.id);
  expect(new Set(seen).size).toBe(5);
  expect(third.nextCursor).toBeNull();
});

test("recomputing Popularity mid-page does not duplicate or skip the Shows a learner has not reached", async () => {
  // Popularity percentiles are recomputed as the catalogue grows, so rows
  // reorder between requests (ADR-0002). Under offset pagination, a Show moving
  // up past the page boundary shifts every later row down, so the next page
  // repeats a Show the learner has already seen. A keyset cursor is anchored to
  // an ordering *value*, so the rows behind it are unaffected by what happens
  // ahead of it.
  const ids = new Map<string, string>();
  for (const [title, popularity] of [
    ["Alfa", 0.9],
    ["Bravo", 0.7],
    ["Charlie", 0.5],
    ["Delta", 0.3],
    ["Echo", 0.2],
    ["Foxtrot", 0.1],
  ] as const) {
    ids.set(title, await givenPublishedShow(h.db, { title, popularity }));
  }

  const first = await browse("targetLanguage=es&limit=2");
  expect(first.shows.map((show) => show.title)).toEqual(["Alfa", "Bravo"]);

  // Foxtrot's Popularity is recomputed from least to most popular — it jumps from
  // the far end of the list to a position the learner has already scrolled past.
  await h.db.query("UPDATE shows SET popularity = $1 WHERE id = $2", [0.99, ids.get("Foxtrot")]);

  const second = await browse(`targetLanguage=es&limit=2&cursor=${first.nextCursor}`);
  const third = await browse(`targetLanguage=es&limit=2&cursor=${second.nextCursor}`);

  // Nothing already seen comes back, and every Show that did not move is served
  // exactly once. Foxtrot is missed on this walk because its Popularity crossed
  // to a place the learner had already passed — accepted and bounded to the Shows
  // that actually moved, per ADR-0011.
  const seen = [...first.shows, ...second.shows, ...third.shows].map((show) => show.title);
  expect(seen).toEqual(["Alfa", "Bravo", "Charlie", "Delta", "Echo"]);
  expect(new Set(seen).size).toBe(seen.length);
});

test("a cursor this API did not issue is rejected", async () => {
  const response = await h.api.inject({ method: "GET", url: "/shows?targetLanguage=es&cursor=nonsense" });

  expect(response.statusCode).toBe(400);
  expect(response.json().error).toBe("invalid_cursor");
});
