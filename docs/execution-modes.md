# Execution modes

Browser is the default. Both modes share the landing page, workspace and public GitHub metadata loader. The mode indicator reflects configuration only. Interface preferences can persist locally. The [public preview](https://repomind-ai.pages.dev/) uses browser mode. In either configuration, submitting a validated public homepage requests metadata directly from GitHub. No local service, credentials or model are needed. The dashboard caches up to 20 results in memory for five minutes. Refresh skips the cache and remains subject to GitHub limits. Selected public files can be previewed directly. Both configurations run [source statistics](analysis-pipeline.md) in a browser worker on explicit request. Unsupported browsers retain file viewing and show an analysis error. Neither mode persists source or results. [Tree-sitter](tree-sitter.md) runs inside the same browser worker for supported files. AI remains planned.

Both configurations offer [local ZIP ingestion and repository analysis](repository-ingestion.md) in the browser. Choosing Upload ZIP does not select the backend execution mode. No local server is contacted. The GitHub limits below apply to public GitHub inputs only.

## File tree limits

Both modes use the same browser Git Trees request and shared GitHub request quota. [GitHub limits recursive responses](https://docs.github.com/en/rest/git/trees#get-a-tree) to 100,000 entries and 7 MB. The client stops reading above 8 MiB of decoded JSON and reports an error because incomplete JSON cannot be processed safely. Usable truncated responses show partial counts without fetching subtrees.

The preview retains up to 2,000 regular files by default and at most 4,000 nodes including inferred directories. Paths are limited to 64 segments, 4,096 UTF-16 code units per path and one million combined across retained paths. Processing yields every 500 entries. Pages mount at most 100 rows. The two-minute cache holds up to three trees and 6,000 nodes in total. These bounds limit work but do not guarantee a fixed browser heap size.

## Source preview limits

Both modes request a single raw Git blob on explicit selection. The source timeout is 20 seconds. GitHub quota and retry deadlines are shared across all three endpoints. Unknown sizes are blocked before retrieval. The per-file limit defaults to 512 KiB and cannot exceed either the aggregate budget (50 MiB by default) or a 2 MiB preview ceiling. Streamed sizes must match tree metadata. Text is UTF-8 only.

The cache evicts least-recently-used entries above 30 files or 10 MiB of source bytes. It reserves room under the aggregate budget for incoming files. Entries expire five minutes after retrieval. Expired files release their viewer content and require explicit reload. These budgets measure content bytes, not browser heap overhead. The dashboard renders large previews in parts of up to 32,768 UTF-16 code units.

## Explorer

Both modes share the browser workspace. Internal navigation preserves the repository, tree and tabs without network activity. Up to ten tabs share one active editor. Syntax highlighting falls back to plain text above 200,000 UTF-16 code units, for lines over 8,000 units, unsupported types or a missing grammar. File eligibility and source limits still apply. Editor settings accept 11 to 24 px text and a 200 to 480 px tree width constrained to the available space. Defaults are 14 px, wrapping off and a 280 px tree. Blocked storage leaves controls usable in memory.

## Future capabilities

| Planned behavior | Public browser | Full local |
| --- | --- | --- |
| Installation | Visit the static site in a compatible browser | Run the frontend and Python service locally |
| Access | Authorized public GitHub repositories and local ZIP files | Authorized public and private repositories, ZIP and local inputs |
| Privacy | GitHub sees retrieval requests. Analysis stays on the device | Files stay on the device. GitHub access still requires network requests |
| Resources | Worker CPU, browser memory, WASM and storage quotas | Local CPU, RAM and disk subject to explicit budgets |
| Analysis | Browser parsers and graph traversal | Python Tree-sitter, NetworkX and larger jobs within device limits |
| Storage | Memory only | Private working directory and SQLite with deletion controls |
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

Limits accept positive decimal safe integers without leading zeros. Invalid fields fall back independently. The regular file count limits the tree preview. Size budgets restrict source preview and cache use while leaving tree metadata visible.
