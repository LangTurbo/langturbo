# Popularity is a within-source percentile, not an absolute score

Popularity is stored as a Show's percentile standing among Shows of its own source kind, so that a single list can interleave podcasts and YouTube channels in a meaningful order.

An absolute cross-source score would need an exchange rate between YouTube's subscriber and view counts and… nothing: there is no public listener count for a podcast from any provider, so podcast popularity can only ever be inferred from proxies (chart positions, review counts, directory priority). Normalising those onto YouTube's scale is an unvalidatable judgement call, and getting it wrong means YouTube channels win every list permanently. Ranking each Show only against its own kind and comparing percentiles avoids inventing that exchange rate.

## Consequences

- `Show` carries a single popularity column, not a per-source pair — the percentile is already normalised.
- Percentiles are meaningful only relative to the current catalogue, so they must be recomputed as the catalogue grows, not written once at ingest.
- A source with a weak popularity signal still produces a usable ordering, since only relative order within that source matters.
