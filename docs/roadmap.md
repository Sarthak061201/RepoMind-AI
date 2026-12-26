# Development roadmap

**Current milestone · Phase 2 IN PROGRESS.** The landing page and workspace run independently of the API.

- Complete in Phase 2 — dashboard layout, sidebar navigation, responsive application shell, theme switching, settings, help, local GitHub URL checks, identity preview and reusable analysis progress UI.
- Pending in Phase 2 — initial public preview deployment.
- Pending in Phase 3 — actual repository retrieval.

| Phase | Status | Scope |
| --- | --- | --- |
| 1. Foundation | Complete | Monorepo, React landing page, FastAPI metadata and health, dual execution design, shared contracts, centralized settings and tests |
| 2. Frontend experience | IN PROGRESS | Responsive dashboard, layout, navigation, URL input, progress UI and initial public preview |
| 3. Repository ingestion | Planned | Verify repository access, retrieve public metadata and files, handle rate limits, filtering, size budgets, real progress, cancellation and errors |
| 4. Browser static analysis | Planned | Web Workers, Tree-sitter WASM, language detection, multilingual imports, functions, classes and unsupported-language fallback |
| 5. Graph engine | Planned | Graph construction, dependency resolution, traversal, interactive visualization, node inspection, search, filters and export |
| 6. Repository intelligence | Planned | Explorer, code viewer, statistics, change impact and what-if analysis |
| 7. Local backend capabilities | Planned | Authorized repository import, safe ZIP handling, SQLite, Python analysis, NetworkX and deletion |
| 8. Security and privacy | Planned | Existing authorized alerts, privacy controls, retention settings, audit logging and responsible AI infrastructure |
| 9. Non-LLM public release | Planned | Integration tests, performance, accessibility, GitHub Actions, public deployment, portfolio documentation and release preparation |
| 10. AI handover | Planned | Finalize integration contracts, document evidence, prepare examples and handover instructions |
| 11. AI implementation | Developer 2 | Local LLM, browser feasibility, retrieval-augmented generation, embeddings, graph explanations, defensive remediation, chatbot and responsible AI verification |
| 12. Final integration | Planned | End-to-end tests, AI evaluation, deployment updates, final documentation and resume-ready release |

Developer 1 implementation stops at the phase 10 handover. Developer 2 owns phase 11. Apply privacy and security controls from first ingestion onward. Phase 8 reviews them across the system.
