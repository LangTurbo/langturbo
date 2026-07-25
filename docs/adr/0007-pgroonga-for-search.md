# PGroonga for search, scoped to one target language

Search runs on a single PGroonga index over Show title and description, using the default `TokenBigram` tokenizer. Target language is a **required** search parameter, not an optional filter.

The catalogue spans all 100 languages Whisper recognises (ADR-0010), and Postgres's built-in full-text search cannot serve them: `to_tsvector` needs a per-language dictionary and ships roughly 29, leaving most of our languages with no configuration at all — and Japanese, Korean, Mandarin, Cantonese, and Thai effectively unsearchable, since native FTS has no way to segment text without word separators. PGroonga's `TokenBigram` tokenizer is hybrid: bigrams for non-space-separated scripts, word splitting for the rest, so one index serves every Supported language with no per-language setup.

Language is required rather than optional because unscoped search across 100 languages is actively bad. Cognates across related languages are the norm — "historia" hits Spanish, Portuguese, Italian, Catalan, and Galician at once, and Serbian/Croatian/Bosnian are mutually intelligible — while bigram tokenization amplifies the collision by matching substrings. The language predicate does the disambiguation the tokenizer cannot. Nobody browses a catalogue in a language they don't speak, so the flexibility of global search serves no real user.

## Consequences

- PGroonga is a Postgres extension, so the database image must ship it — this constrains hosting to somewhere we control the Postgres build, ruling out managed providers that don't offer it.
- The set of valid target languages is the 100 Supported languages of ADR-0010, which also bounds the `/languages` endpoint — though that endpoint reports only languages with Published Shows, so the long tail never surfaces empty.
- Language detection accuracy is not uniform across the 100, so long-tail coverage will be thin. Accepted: unconfirmed Shows stay unpublished, so this shows up as missing coverage, never as wrong data.
- Results are ranked by relevance blended with Popularity, since bigram relevance on short titles produces frequent near-ties.
