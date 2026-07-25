# Category is always derived, never ingested

Every Show is filed under exactly one Category from a single vendored taxonomy (Apple Podcasts' top-level categories), and that Category is always decided by our own classifier — for podcasts as well as YouTube channels.

The tempting alternative was to trust `<itunes:category>` for podcasts and only classify YouTube channels, where no comparable field exists. We rejected it because `<itunes:category>` is self-declared by publishers, who apply it loosely and strategically (conversational shows pile into Society & Culture; publishers pick categories they think they can chart in). Trusting it would put a Spanish history podcast on a different shelf from a Spanish history YouTube channel — the exact inconsistency the single taxonomy exists to prevent. Self-declared categories and YouTube's `topicDetails.topicCategories` are therefore treated as *signals into* the classifier, not as answers.

## Consequences

- One code path decides every Category in the catalogue, so shelves are internally consistent even though sources aren't.
- Improving the classifier means reclassifying the existing catalogue, not just newly-crawled Shows.
- A manual override is required as an escape hatch, and the classifier must never clobber it.
- Apple's taxonomy is vendored as a frozen list in code, so our shelves don't move if Apple restructures theirs.
- Gaming, vlog, and reaction content — large on YouTube — have no good home in Apple's taxonomy. If they become a meaningful slice of the catalogue, extending the taxonomy is a decision to revisit.
