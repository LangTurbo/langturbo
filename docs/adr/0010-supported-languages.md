# Supported languages: all 100 Whisper language codes, no quality cut

langturbo carries every language Whisper recognises — all 100 codes in its `LANGUAGES` set. No transcription-quality threshold is applied to the language set.

A quality cut was considered in detail and rejected. Whisper `large-v3` publishes per-language error rates on two datasets, and they disagree so sharply that the cut depends entirely on which you pick: Vietnamese is 8.6% on FLEURS and 79.6% on Common Voice 15; Finnish 7.7% vs 49.2%; Danish 12.0% vs 36.2%. FLEURS is clean read Wikipedia prose, Common Voice is volunteer recordings with varied mics and noise — and podcasts, being spontaneous and music-bedded, resemble neither. Worse, only 57 languages have a Common Voice score and 61 a FLEURS score, so any threshold silently excludes the ~40 unmeasured languages regardless of how good they actually are, and excludes Cantonese and the regional Mandarin variants purely for benchmark gaps. A cut would therefore encode benchmark artifacts as product policy.

The catalogue's real gate is elsewhere and already sufficient: ADR-0005 only Publishes a Show whose language we can *confirm*. Language identification is a much easier task than transcription and correlates only loosely with WER, so weak languages self-limit through that gate — they yield thin coverage rather than wrong data. Adding a hardcoded quality list on top would suppress languages the pipeline handles fine.

## Consequences

- Transcription quality in the macOS app will vary widely by language, and for low-resource languages it will be poor. This is accepted and visible to the user rather than hidden by exclusion.
- The 100 codes are the vendored enum for `target_language`, and they bound the `/languages` endpoint — which reports only languages that actually have Published Shows, so empty ones never surface to a learner.
- Regional varieties are not language codes: Whisper has one `zh` and one `yue`, so Mandarin-TW vs Mandarin-CN belongs in the Accent field.
- If real-world quality proves unacceptable for some languages, hiding them is a display decision the API can make later from measured data — cheaper and better-informed than a benchmark-derived list chosen up front.
