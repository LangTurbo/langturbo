# Language is confirmed by a three-step cascade, ending in audio

A Show's target language is established by escalating through three signals: what the source declares (RSS `<language>`, YouTube `defaultAudioLanguage`), then text detection over title/description/recent item titles, then — only when the cheap signals disagree or are absent — language identification on a short audio sample. Language is the single gate for the catalogue: a Show without a Confirmed language is not Published.

Declared metadata alone is unusable (`<language>` is often wrong or missing, `defaultAudioLanguage` is unset on most channels). Text detection alone fails on a real and important pattern: shows whose descriptions are written in English to court international audiences while the audio is entirely in the target language. Audio is the only signal that reflects what a learner will actually hear, so it is the tiebreak — but it is also the only step that costs a media download plus inference, so it must not run on the whole corpus.

## Consequences

- The large majority of Shows confirm on declared-plus-text agreement; only conflicts and weak signals reach audio, making the audio queue bounded and rate-limitable.
- Audio language ID needs a sample, not a transcript — a short clip with a small model is sufficient, not a full-length high-accuracy transcription.
- Audio detection fetches an episode transiently and does not store it, keeping Episodes out of scope.
- A Show whose language cannot be confirmed stays unpublished rather than being guessed at, so improving detection later *grows* the catalogue rather than correcting it.
- Learner-oriented content is not filtered out; it competes on Popularity within its Category like anything else.
- Any language Whisper recognises can be Published (ADR-0010), so this cascade is the *only* language gate — coverage in weak languages stays thin rather than wrong.
