# langturbo backend

The Show catalogue: the read API plus the jobs that populate it.

One TypeScript/Node codebase, deployed as two roles from one image — `web` (the
read API) and `jobs` (the queue worker). See `../CONTEXT.md` for the vocabulary
and `../docs/adr/` for the decisions.

## Running it locally

Postgres must be the PGroonga image, not a plain one: PGroonga is an extension
and the tokenizer *is* the search behaviour (ADR-0007).

```sh
npm install
npm run db:up                      # Postgres + PGroonga on :6543
export DATABASE_URL="postgres://langturbo:langturbo@localhost:6543/langturbo"
npm run migrate
npm run web                        # the read API on :3000
npm run jobs                       # the queue worker, in another shell
```

`npm run db:down` removes the container and its volume.

## Running one job

Every job is an independently invokable entry point (ADR-0009), so an operator
can develop and debug one at a time:

```sh
npm run job -- <job-name> '<json-data>'
```

For example, the manual admin path — how the catalogue gets fixed when
automation is wrong, and how a new target language is bootstrapped:

```sh
npm run job -- add-show '{"platform":"podcast_rss","identity":"https://example.com/feed.xml","title":"Historia de España"}'
npm run job -- confirm-show-language '{"platform":"podcast_rss","identity":"https://example.com/feed.xml","targetLanguage":"es"}'
npm run job -- set-show-category '{"platform":"podcast_rss","identity":"https://example.com/feed.xml","category":"History"}'
curl "localhost:3000/shows?targetLanguage=es"
```

The Show appears only after that last step: the admin path bypasses discovery,
not the Published gate. A Show needs a Confirmed language *and* a Category
before any learner sees it.

Running a job with no name lists the jobs that exist.

## Tests

```sh
npm run db:up
npm test
npm run typecheck
```

Tests run against the real PGroonga image — a stub would test nothing and SQLite
cannot segment Japanese or Thai. Each test file gets its own database, cloned
from one migrated template.

Three seams, and only three:

1. **Assertion seam — the HTTP API.** Every test asserts through it. Tests never
   read the database to check a result: a test that queries the schema is testing
   the schema, not the catalogue.
2. **Action seam — job entry points**, invoked in-process, so no test waits on
   wall-clock scheduling.
3. **Fake boundary — the outbound gateway** (arrives with #5), one configurable
   fake for all five external dependencies.

## Layout

```
src/
  catalogue/   Catalogue (reads, Published only) and Shows (writes)
  db/          pool, migration runner, migrations/
  domain/      the vendored lists: 100 Supported languages, 19 Categories
  jobs/        registry, runtime (pg-boss), CLI entry points, admin path
  web/         Fastify app, routes
tests/         one file per behaviour area; support/ holds the harness
```
