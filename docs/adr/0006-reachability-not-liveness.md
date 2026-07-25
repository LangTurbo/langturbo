# Health means reachability only, and never deletes

Health checks track one thing: whether a Show's Source still resolves and returns valid content. A Show that has failed continuously for three months is unpublished — its row is retained with a rejection reason, never deleted. Publishing cadence is not tracked at all.

Most catalogues cull shows that stopped publishing. We deliberately don't, because a learner is a *listener*, not a subscriber: a 200-episode Spanish history podcast that ended in 2019 is exactly as useful as one publishing weekly. Liveness would delete good content for a property the user doesn't care about — and would silently cull seasonal shows between seasons. Retention on unpublish follows from ADR-0004: deleting the row means the next bulk dump re-imports the feed, re-runs the language cascade (possibly paying for an audio download), and rediscovers that it's dead — every cycle, forever.

## Consequences

- The catalogue will contain many long-finished Shows. This is intended, not drift.
- Failures need a `first_failed_at` that clears on any success, so the three-month clock measures *continuous* failure and transient outages don't accumulate toward it.
- A single failed check never unpublishes a Show, so a slow host or transient 500 can't silently remove good content.
- Unpublishing is a status change, so a feed that comes back is a flip with its history intact.
- Nothing in the model can answer "is this Show still going?" — if that's ever needed for display, it's a new field, not a repurposed health check.
