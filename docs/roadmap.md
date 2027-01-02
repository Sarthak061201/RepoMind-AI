# Development roadmap

**Current milestone | Phase 4 IN PROGRESS**

- Phase 2 is complete. The [public preview](https://repomind-ai.pages.dev/) is deployed on Cloudflare Pages.
- Phase 3 public metadata retrieval is complete and verified in a local production build against GitHub. The dashboard supports refresh, cancellation, temporary caching, rate limits and error recovery.
- Phase 3 directory tree retrieval and preview are complete. The local production build was verified against the public RepoMind-AI tree. Search, expansion, structural statistics and partial previews are available.
- Phase 3 on-demand Git blob retrieval, eligibility filtering, bounded source caching and plain-text preview are complete. Four selected RepoMind-AI files were verified in a local production build.
- The dedicated read-only File Explorer, shared workspace, syntax highlighting, tabs and in-file navigation are implemented.
- Phase 3 remains IN PROGRESS. Public metadata, tree retrieval, filtering, bounded on-demand file loading, rate limits, cancellation and error handling are implemented. The workspace reports request states. It does not measure aggregate ingestion progress or establish complete source coverage. Full ingestion remains open even when all cached files finish processing.
- Phase 4 IN PROGRESS. [Browser source statistics](analysis-pipeline.md) include bounded worker processing, cancellation and known eligible file coverage. Initial [Tree-sitter WASM integration](tree-sitter.md) is complete for Python, JavaScript, TypeScript and TSX in local production preview. Bounded previews, syntax diagnostics, separate coverage and editor navigation are verified. [Named symbol extraction](symbol-extraction.md), active-file outlines, analyzed-symbol search and source navigation are verified in local production preview. Import extraction, dependency resolution and graphs remain pending.

| Phase | Status | Scope |
| --- | --- | --- |
| 1. Foundation | Complete | Monorepo, React landing page, FastAPI metadata and health, dual execution design, shared contracts, centralized settings and tests |
| 2. Frontend experience | Complete | Responsive dashboard, layout, navigation, URL input, progress UI and initial public preview |
| 3. Repository ingestion | IN PROGRESS | Verify repository access, retrieve public metadata and files, handle rate limits, filtering, size budgets, real progress, cancellation and errors |
| 4. Browser static analysis | IN PROGRESS | Web Workers, Tree-sitter WASM, language detection, multilingual imports, functions, classes and unsupported-language fallback |
| 5. Graph engine | Planned | Graph construction, dependency resolution, traversal, interactive visualization, node inspection, search, filters and export |
| 6. Repository intelligence | Planned | Analysis-backed explorer features, statistics, change impact and what-if analysis |
| 7. Local backend capabilities | Planned | Authorized repository import, safe ZIP handling, SQLite, Python analysis, NetworkX and deletion |
| 8. Security and privacy | Planned | Existing authorized alerts, privacy controls, retention settings, audit logging and responsible AI infrastructure |
| 9. Non-LLM public release | Planned | Integration tests, performance, accessibility, GitHub Actions, public deployment, portfolio documentation and release preparation |
| 10. AI handover | Planned | Finalize integration contracts, document evidence, prepare examples and handover instructions |
| 11. AI implementation | Developer 2 | Local LLM, browser feasibility, retrieval-augmented generation, embeddings, graph explanations, defensive remediation, chatbot and responsible AI verification |
| 12. Final integration | Planned | End-to-end tests, AI evaluation, deployment updates, final documentation and resume-ready release |

Developer 1 implementation stops at the phase 10 handover. Developer 2 owns phase 11. Apply privacy and security controls from first ingestion onward. Phase 8 reviews them across the system.
