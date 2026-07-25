# langturbo

A discovery catalogue of podcasts and YouTube channels in the language you're learning, for intermediate-to-advanced learners who want real content rather than graded material. The backend discovers, classifies, and ranks Shows; a macOS client browses them.

## Language

**Show**:
A podcast show or YouTube channel that publishes in a single target language. Every Show discovered by any means is a Show, whether or not it ever reaches the catalogue — see ADR-0004.
_Avoid_: Channel, feed, podcast, series (these name a Show's source or its medium, not the Show itself); Candidate (a Show awaiting review is still a Show)

**Published**:
The state of a Show that is served by the API — reached automatically once its language is confirmed, it is Reachable, and it has a Category. The only Shows a learner ever sees. No human approves a Show; a human only ever corrects one.
_Avoid_: Approved, live, active (active describes publishing cadence, not catalogue membership)

**Reachable**:
Whether a Show's Source still resolves and returns valid content. The only health property the catalogue tracks — a Show that has failed continuously for three months is unpublished. Publishing cadence is deliberately not tracked; a Show that stopped publishing years ago is still good listening — see ADR-0006.
_Avoid_: Healthy, alive, active, live

**Rejection reason**:
Why a Show is not Published — unreachable, or language unconfirmed. Recorded per Show so that a later improvement to detection reveals exactly which Shows deserve another look, instead of forcing a full re-evaluation.
_Avoid_: Reject code, exclusion

**Source**:
Where a Show's content comes from — the platform plus the platform-specific identity used to reach it (an RSS feed URL, or a YouTube channel ID). Every Show has exactly one.
_Avoid_: Provider, platform (platform is only the *kind* of Source, not the Source itself)

**Target language**:
The single language a Show publishes in, and the language a learner is learning. A Show has exactly one, drawn from the 100 Supported languages. Required on every search and every browse — no view of the catalogue ever spans languages.
_Avoid_: Language (ambiguous — could mean the learner's native language)

**Supported language**:
One of the 100 language codes Whisper recognises — the full set, with no quality cut applied. A Show whose language falls outside it is never Published, because we could neither confirm it nor transcribe it — see ADR-0010.
_Avoid_: Available language, enabled language

**Category**:
The single shelf a Show sits on, drawn from a vendored top-level taxonomy (Apple Podcasts' categories). The axis learners browse by. Always derived by our Classifier, never taken from what a source declares about itself — see ADR-0001.
_Avoid_: Genre, topic, tag

**Classifier**:
The step that assigns a Show its Category. An LLM given the Show's metadata and whatever the platform declared about itself as evidence, constrained to the vendored taxonomy. Runs once per Show and its verdict is stored — see ADR-0008.
_Avoid_: Categoriser, tagger

**Sweep**:
One pass of trending-content collection from a source platform, recorded so that repeated sightings accumulate into history. The distinctive asset is the accumulated record of Sweeps over time, not any single one.
_Avoid_: Crawl, scrape, run

**Accent**:
The regional variety of a Show's target language (Rioplatense, Castilian, Hochdeutsch). Optional — displayed when known, never required, and not a browse axis.
_Avoid_: Dialect, region, variety

**Popularity**:
A Show's percentile standing among Shows of its own source kind, used to order any list of Shows so the most popular surface first. A percentile rather than an absolute score, because podcasts and YouTube channels expose no comparable raw signal — see ADR-0002.
_Avoid_: Rank, score, rating, subscribers

**Confirmed language**:
A Show's target language as established by our own detection, rather than as declared by its source. The gate for entering the catalogue: a Show whose language we cannot confirm is not Published. Learner-oriented content is *not* excluded — pedagogical intent is a preference expressed through ranking, not a filter.
_Avoid_: Detected language, language check
