---
name: implement
description: "Implement a piece of work based on a spec or set of tickets."
disable-model-invocation: true
---

Implement the work described by the user in the spec or tickets.

Use /tdd where possible, at pre-agreed seams.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

Once done, use /code-review to review the work.

Commit your work to the current branch. Reference each implemented ticket with a
closing keyword the tracker recognises — `Closes #2`, `closes #3` — one keyword
per ticket, since a bare `#3` trailing a single keyword does not close anything.

Then close each implemented ticket per `docs/agents/issue-tracker.md`, commenting
with the commit that shipped it. Do not close the parent issue a set of tickets
was split from unless every one of its children is closed.
