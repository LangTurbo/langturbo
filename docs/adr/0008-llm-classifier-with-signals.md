# The Classifier is an LLM given platform signals as evidence

Category is assigned by a single LLM call per Show, prompted with the Show's title, description, and whatever the platform declared about itself (iTunes' self-declared category, YouTube's `topicDetails.topicCategories`) as *evidence*, constrained to the vendored taxonomy. The verdict is stored with a confidence and re-run only on deliberate reclassification.

Rules over platform signals would be free and deterministic, but ADR-0001 exists because those signals are unreliable — using them as the answer re-introduces the inconsistency we rejected, and `topicCategories` is often absent. A trained classifier or keyword lists would need per-language work across all 100 Supported languages. An LLM is multilingual with no per-language effort and handles semantics that metadata mapping can't ("this Spanish channel is about home renovation"), while still leaving one authority deciding every Category.

## Consequences

- Classification is a once-per-Show cost, not per-request, so it is affordable despite being paid work.
- The pipeline order is fixed: **confirm language first, classify second.** An unconfirmed Show is never Published, so classifying it would be wasted spend.
- Calls run through the jobs queue in batches, not on the request path.
- The taxonomy is passed as a constrained enum so the model cannot invent categories outside it.
- Improving the prompt means reclassifying the existing catalogue — a bulk job, budgeted deliberately.
