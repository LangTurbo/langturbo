# One Docker image, web and jobs roles, self-hosted Postgres with PGroonga

The backend is a single TypeScript/Node codebase built into one Docker image, deployed with Kamal as two roles from that same image: `web` (the read API) and `jobs` (a pg-boss worker running every scheduled and queued job). Postgres runs as a Kamal accessory from a PGroonga-enabled image on a volume. Both roles can share one host.

The "services" in the original sketch — YouTube sweeps, Podcast Index seeding and polling, language confirmation, classification, reachability checks, and later Popularity — are a *logical* decomposition, not separate deployables. Separate services would mean N pipelines and N config sets for a solo pre-launch project, buying isolation nothing yet needs. pg-boss was chosen over BullMQ because it needs no infrastructure beyond the Postgres already required, and over an in-process scheduler because ADR-0005 already commits to a bounded, retrying, rate-limited audio-detection queue — that is a work queue, and an in-process cron would fire duplicate jobs on every replica, doubling YouTube quota spend.

Self-hosted Postgres is forced rather than chosen: PGroonga (ADR-0007) is an extension, and managed providers — Neon, Supabase, RDS — don't permit loading it.

## Consequences

- Jobs are written as independently-invokable entry points, so any of them can be run locally with one command against one database.
- Audio language detection is the only CPU-heavy workload; promoting it to its own Kamal role later is a deployment change, not a rewrite.
- Database backups are entirely our responsibility — no managed provider is doing them.
- The read API is public and unauthenticated, which is acceptable for a read-only catalogue but means rate limiting is the only abuse control.
