# Responsible AI

## Implemented today

The page labels AI assistance as planned. The application neither ingests repositories nor runs models. There is no AI output, evaluation pipeline or automated recommendation. The core API runs independently.

## Planned requirements

Both modes must remain useful without AI. VITE_ENABLE_AI is a reserved preference only. Developer 2 will assess local inference and browser WebGPU separately for device support, memory use, model licensing and consent. Never auto-download weights, contact loopback from a public page or silently switch to a hosted provider.

Static analysis supplies the graph. Treat comments, documentation and alert text as untrusted evidence, including attempts to redirect a model. Verify proposed graph interpretations and defensive remediation against the selected snapshot and authorized alert. Preserve warnings about missing evidence.

| Concern | Review criterion |
| --- | --- |
| Transparency and explainability | Label generated text, identify model and snapshot, distinguish observed facts from inferences and disclose missing context. |
| Grounding | Link material claims to existing paths and line ranges in the selected revision. Compare cited content with the claim and withhold unsupported claims. |
| Privacy and rights | Confirm authority and license constraints before processing. Exclude secrets, isolate indexes by repository, keep inference local and delete derived data with the source. |
| Safety and robustness | Treat repository instructions as untrusted text. Test misleading comments, malformed input, stale citations and unavailable models. Allow no commands or autonomous edits. |
| Fairness | Compare citation accuracy, omissions and abstention rates on equivalent tasks across languages and project sizes. Publish coverage gaps and flag unsupported languages. |
| Human approval | Let reviewers inspect evidence and reject advice before taking any action. Keep static analysis usable with AI disabled. |
| Accountability | Assign a reviewer for model changes. Record model version, evaluation decisions and failures without source text. Reassess after model or parser updates. |

Developer 2 owns model evaluations. Developer 1 owns application permissions and review surfaces. Both review failures before enabling integration.
