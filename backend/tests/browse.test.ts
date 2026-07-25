import { describe, expect, test } from "vitest";
import { harness } from "./support/harness.ts";
import { givenPublishedShow, insertShow } from "./support/arrange.ts";

const h = harness();

const browse = (query: string) => h.api.inject({ method: "GET", url: `/shows?${query}` });

const titlesIn = (response: { json: () => { shows: Array<{ title: string }> } }) =>
  response.json().shows.map((show) => show.title);

test("a Published Show appears in its target language", async () => {
  await givenPublishedShow(h.db, { title: "Historia de España", confirmedLanguage: "es" });

  const response = await browse("targetLanguage=es");

  expect(response.statusCode).toBe(200);
  expect(titlesIn(response)).toEqual(["Historia de España"]);
});

test("a Show in another target language is absent", async () => {
  await givenPublishedShow(h.db, { title: "Historia de España", confirmedLanguage: "es" });
  await givenPublishedShow(h.db, { title: "Nihon no Rekishi", confirmedLanguage: "ja" });

  expect(titlesIn(await browse("targetLanguage=ja"))).toEqual(["Nihon no Rekishi"]);
});

describe("the Published gate", () => {
  test("a Show whose language is unconfirmed is absent", async () => {
    await insertShow(h.db, {
      title: "Unconfirmed",
      declaredLanguage: "es",
      confirmedLanguage: null,
      category: "History",
    });

    expect(titlesIn(await browse("targetLanguage=es"))).toEqual([]);
  });

  test("a Show without a Category is absent", async () => {
    await insertShow(h.db, { title: "Uncategorised", confirmedLanguage: "es", category: null });

    expect(titlesIn(await browse("targetLanguage=es"))).toEqual([]);
  });

  test("an unreachable Show is absent", async () => {
    await givenPublishedShow(h.db, {
      title: "Dead feed",
      confirmedLanguage: "es",
      rejectionReason: "unreachable",
    });

    expect(titlesIn(await browse("targetLanguage=es"))).toEqual([]);
  });
});

describe("target language is required", () => {
  test("a request without a target language is rejected", async () => {
    await givenPublishedShow(h.db, { confirmedLanguage: "es" });

    const response = await browse("");

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toBe("invalid_query");
  });

  test("a request for a language outside the Supported set is rejected", async () => {
    const response = await browse("targetLanguage=klingon");

    expect(response.statusCode).toBe(400);
  });
});

test("Shows are ordered by Popularity, most popular first", async () => {
  await givenPublishedShow(h.db, { title: "Middling", popularity: 0.5 });
  await givenPublishedShow(h.db, { title: "Beloved", popularity: 0.99 });
  await givenPublishedShow(h.db, { title: "Obscure", popularity: 0.01 });

  expect(titlesIn(await browse("targetLanguage=es"))).toEqual(["Beloved", "Middling", "Obscure"]);
});

test("podcasts and YouTube channels interleave in one list", async () => {
  await givenPublishedShow(h.db, {
    title: "Podcast, very popular",
    sourcePlatform: "podcast_rss",
    popularity: 0.9,
  });
  await givenPublishedShow(h.db, {
    title: "Channel, middling",
    sourcePlatform: "youtube_channel",
    popularity: 0.5,
  });
  await givenPublishedShow(h.db, {
    title: "Podcast, obscure",
    sourcePlatform: "podcast_rss",
    popularity: 0.1,
  });

  const response = await browse("targetLanguage=es");

  expect(titlesIn(response)).toEqual([
    "Podcast, very popular",
    "Channel, middling",
    "Podcast, obscure",
  ]);
  expect(response.json().shows.map((show: { medium: string }) => show.medium)).toEqual([
    "audio",
    "video",
    "audio",
  ]);
});
