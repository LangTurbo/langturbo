# YouTube acquisition uses the official Data API, not scraping

Shows are discovered from YouTube via the official Data API v3 — daily `videos.list?chart=mostPopular` sweeps across regions and categories to surface channels, then batched `channels.list` calls to enrich them. Scraping is deliberately not used.

The initial instinct was to scrape, on the assumption that API quota made bulk discovery impossible. The arithmetic says otherwise: `search.list` sits in a separate Search Queries bucket capped at 100 calls/day, but `videos.list`, `channels.list`, and `playlistItems.list` each cost **1 unit** against a 10,000 unit/day pool. A trending sweep of ~100 regions × ~15 categories costs ~1,500 units and returns tens of thousands of channel sightings; `channels.list` enriches 50 channels per unit. The strategy fits comfortably inside the free tier, and the API returns strictly more than an HTML scrape would — notably `topicDetails.topicCategories` and `defaultAudioLanguage`, which the classifier and language detection depend on.

## Consequences

- Discovery is bounded to channels that trend somewhere, which is accepted: exhaustively enumerating YouTube is impossible, and popular channels are the target anyway.
- `regionCode` is a *sampling* device, not a language filter — trending lists are linguistically mixed, so target language must be determined separately.
- The distinctive asset is the accumulated history of daily sweeps, not any single snapshot; it also feeds Popularity.
- If the 10,000-unit pool ever binds, scraping specific gaps is a reversible follow-up decision.
