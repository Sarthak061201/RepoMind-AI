# Execution modes

Browser is the default. Both modes share the landing page, workspace and public GitHub metadata loader. The mode indicator reflects configuration only. Interface preferences can persist locally. The [public preview](https://repomind-ai.pages.dev/) uses browser mode. In either configuration, submitting a validated public homepage requests metadata directly from GitHub. No local service, credentials or model are needed. The dashboard caches up to 20 results in memory for five minutes. Refresh skips the cache and remains subject to GitHub limits. File retrieval, analysis, persistence and AI are future work.

| Planned behavior | Public browser | Full local |
| --- | --- | --- |
| Installation | Visit the static site in a compatible browser | Run the frontend and Python service locally |
| Access | Authorized public GitHub repositories | Authorized public and private repositories, ZIP and local inputs |
| Privacy | GitHub sees retrieval requests. Analysis stays on the device | Files stay on the device. GitHub access still requires network requests |
| Resources | Worker CPU, browser memory, WASM and storage quotas | Local CPU, RAM and disk subject to explicit budgets |
| Analysis | Browser parsers and graph traversal | Python Tree-sitter, NetworkX and larger jobs within device limits |
| Storage | Memory first, optional IndexedDB later | Private working directory and SQLite with deletion controls |
| AI | Optional browser inference subject to feasibility | Optional local model under user control |
| Limits | CORS, API quotas, eviction, mobile memory and supported languages | Installation, service availability, permissions and device capacity |

Both paths feed the same [contracts](data-contracts.md) and React views. Never fall back to uploading data or probing a local service when browser analysis fails.

## Public settings

Copy [frontend/.env.example](../frontend/.env.example) to frontend/.env for local overrides. Restart Vite or rebuild. Everything prefixed VITE_ is public. Root .env is reserved for FastAPI.

| Variable | Default and validation |
| --- | --- |
| VITE_APP_NAME | RepoMind AI when missing or blank |
| VITE_EXECUTION_MODE | Only local selects the backend mode. Other values resolve to browser |
| VITE_LOCAL_API_URL | Ignored in browser mode. Local accepts HTTP(S) loopback origins without credentials, query or path, defaulting to http://127.0.0.1:8000 |
| VITE_ENABLE_AI | false. Only trimmed case-insensitive true opts in. Currently inert |
| VITE_MAX_REPOSITORY_FILES | 2000 files |
| VITE_MAX_FILE_SIZE_KB | 512 KiB per file |
| VITE_MAX_REPOSITORY_SIZE_MB | 50 MiB combined |

Limits accept positive decimal safe integers without leading zeros. Invalid fields fall back independently. These are proposed processing budgets, not measured capacities or active ingestion controls. Future providers must check actual bytes, also enforce independent hard limits and reduce work when resources run low.
