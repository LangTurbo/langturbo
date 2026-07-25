# Cursor pagination tolerates drift when Popularity is recomputed

Browse pages are keyset cursors over `(popularity, id)`. Because Popularity is recomputed as the catalogue grows (ADR-0002), a Show whose percentile moves *while a learner is paging* can be served twice or missed once on that walk. We accept this rather than pin each walk to a snapshot.

The alternative was a stable snapshot per walk — a materialised ordering, or a repeatable-read transaction held across requests. Both mean the catalogue must remember a walk: server-side state keyed to a cursor, expiring on a timer, for an unauthenticated public API where every client is anonymous and a page may never be requested. That is a cache with an eviction policy, bought to fix a wobble in the tail of a list ordered by an approximate popularity signal that is itself recomputed. Offset pagination is strictly worse and was never a candidate: it duplicates and skips rows for *every* concurrent insert, not just for rows that moved.

## Consequences

- The paging guarantee is bounded, and worth stating precisely: no Show is served twice or missed **because of paging itself**. Only a Show whose Popularity crossed the cursor mid-walk can be affected, and only on that walk — the next request from the top is consistent again.
- `GET /shows` therefore promises ordering, not a transactional view of the catalogue. A client that must show a Show exactly once per session has to de-duplicate on `id`.
- Popularity recomputation should run as a single batch rather than trickling row by row, so the window in which any walk can drift is short.
- If drift ever becomes visible enough to complain about, the fix is a snapshot ordering keyed to a cursor — not a change to the cursor's shape.
