# Discovered and published Shows share one table

Everything discovered — every trending YouTube channel, every feed in the Podcast Index dump — is a row in `shows` carrying a lifecycle status. The API serves only Published rows. There is no separate `candidates` table.

Both acquisition paths are bulk and noisy: the Podcast Index dump holds millions of feeds of which most are dead, wrong-language, or learner content, and daily trending sweeps re-surface the same channels constantly. A separate `candidates` table would duplicate nearly every column of `shows`, add a promotion step that can drift, and raise "which table do I query?" on every read. One table keeps a single durable identity per source for its whole life — which matters when a Show rejected in January starts publishing properly in June and its history is worth having.

## Consequences

- "How many Shows do we have?" is ambiguous unless qualified — hence the glossary distinguishes **Show** (the entity) from **Published** (catalogue membership).
- Every read path serving learners must filter on Published. A missing filter leaks spam and dead feeds into the catalogue, so this belongs behind a single query layer rather than being repeated per endpoint.
- Rejection must be durable and keyed on source identity, so crawlers skip known rejects cheaply instead of re-classifying millions of feeds each cycle.
- Rejections carry a reason, so changing one filter (language detection, learner-content heuristics) identifies exactly which rejects to revisit instead of forcing a full re-evaluation.
