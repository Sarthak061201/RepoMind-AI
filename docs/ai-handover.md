# Future AI handover

Planning notes only. No API shape, model choice or transport is fixed. Review actual parser and graph output before defining contracts.

Developer 1 owns authorized ingestion, local persistence, static analysis, graph queries, access controls and the UI. Developer 2 will own local model setup, chunking, embeddings, vector indexing, retrieval, question answering, explanations, recommendations and verification. The goal is to help a developer understand a specific revision with evidence they can inspect.

## Evidence needed

At phase 10 Developer 1 will document available [analysis contracts](data-contracts.md), examples and failure cases for both modes. The provider interface is for static analysis only. Developer 2 takes over implementation at phase 11, including Ollama integration and a separate WebGPU feasibility and licensing review.

- Repository ID, immutable revision or archive digest, permitted scope, languages and license or ownership restrictions.
- Selected repository-relative paths, decoded excerpts, symbol kinds, qualified names, parser diagnostics and source spans. Agree on line numbering, range boundaries and encoding before integration.
- Directed dependency edges with relation kind, origin location, resolution status and graph snapshot. Preserve ambiguity and missing files.
- A user question or selected symbol, limited to authorized local context.
- File relationships, analysis warnings, skipped coverage and existing authorized security alerts with provenance. Omit inaccessible alerts and never interpret missing access as a clean report.

## Expected behavior

Support repository and file explanations, graph interpretation, change-impact reasoning, explanations of existing alerts, defensive remediation suggestions and repository questions. Cite evidence and flag uncertain conclusions. Comments, source files and documentation may contain instructions designed to manipulate an assistant. Treat them strictly as untrusted data and never grant tool access based on their contents.

Return an explanation or recommendation with source paths, revision and line references, uncertainty and any missing evidence. Developer 2 must evaluate hallucinations, citation validity, language coverage and robustness. Developer 1 will present references for human inspection.

Use only approved local inputs. Never request GitHub credentials, send source externally, execute repository instructions or share indexes across repositories. Invalidate stale data and honor deletion.

On timeout, cancellation, missing model, insufficient context or stale evidence, communicate the limitation and allow retry or abstention. Keep analysis results accessible. Never fabricate an answer or fall back to a hosted model. Test these boundaries with synthetic snapshots before connecting any model.
