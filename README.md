# RepoMind AI

**Understand your codebase before you change it.**

RepoMind AI is a local-first repository intelligence project. When imports span hundreds of files, following a call or estimating the effects of an edit can take longer than writing the change. The goal is to turn a repository into a navigable map with evidence tied to source locations.

## Status · 0.1.0 · Under development

The [public preview](https://repomind-ai.pages.dev/) is deployed on Cloudflare Pages from main. Phase 2 is complete. Phase 3 browser ingestion is implemented. Phase 5 graph engine work is in progress. This checkout includes local static analysis and a read-only File Explorer. Changes reach the site through the existing deployment pipeline once merged.

Select **Open Workspace** to get started. Browser mode requires no installation, login, token or FastAPI server. Source preview, statistics, syntax inspection and named symbol search are available. After analysis, search [Dependencies](docs/dependency-analysis.md) for imports, filter by resolution status and select a source line to inspect it. Use **Imported by** in File Explorer to see observed references. External candidates are unverified and coverage depends on the files scanned.

| Route | Available today |
| --- | --- |
| / | Landing page and project links |
| /dashboard | Public GitHub and local ZIP inputs, repository and folder estimates, progress, coverage and analysis results |
| /explorer | Shared repository tree, up to ten file tabs and a read-only CodeMirror viewer |
| /graph | Observed file dependencies, connectivity rankings and circular groups |
| /impact, /security, /assistant | Planned feature descriptions and return navigation |
| /settings | Dark, light or system appearance, desktop sidebar width, configuration and preference reset |
| /help | FAQ and documentation links |

The desktop sidebar collapses to icons. Below 1024 CSS pixels, use the menu button and Escape to open and close navigation. The theme button switches between dark and light. Choose System in Settings to follow device changes. Only theme, sidebar, editor font size, line wrapping and tree width persist in local storage. With storage blocked, changes last for the current page session.

### Load a public repository

On the dashboard, paste a public repository homepage or choose the example to fill the field. Press Enter or select **Load Repository**. Supported forms include `https://github.com/owner/project`, a trailing slash or `.git` suffix, `www.github.com/owner/project` and `github.com/owner/project`. Surrounding whitespace is trimmed. The preview preserves capitalization and shows the owner, repository name and canonical HTTPS URL.

Typing, choosing the example and validation stay local. Submitting a valid URL sends its owner and name to the GitHub REST API. The dashboard shows public details, topics, stars, forks, subscribers and open issues including pull requests. **Copy URL** copies the canonical address and **View on GitHub** opens it.

Up to 20 successful results stay in dashboard memory for reuse for five minutes. **Refresh metadata** requests new data. The workspace survives route changes. Clear the repository or reload the page to discard it. Cancel stops an active request. Check the address and public access if unavailable. Retry connection failures manually and wait until the displayed time if GitHub limits requests.

### Analyze an authorized repository

Choose **Upload ZIP**, drop or browse for a local archive, then select **Load ZIP Repository**. The archive stays in this browser. The default limits are 50 MiB compressed and expanded, 2,000 regular files and 512 KiB per eligible file. Encrypted archives and symlinks are rejected.

For GitHub, load the file tree first. With either source, review the estimate and choose **Analyze Repository** or select a folder. GitHub analysis uses one request per uncached file and reserves five known requests for browsing. **Analyze available files** can yield partial results. Use **Continue Analysis** for remaining files when budget permits. Switching inputs clears the workspace. Only analyze code you have permission to access. See [repository ingestion](docs/repository-ingestion.md).

### Explore the file tree

Select **Load File Tree** after loading a public repository. The dashboard uses one [Git Trees request](https://docs.github.com/en/rest/git/trees#get-a-tree) for the default branch on a cache miss. Expand folders or search by name, extension or path without further requests. Press Escape to restore your previous expansion. Symlinks and submodules stay closed. File types are inferred from names. Browsing and searching do not request contents.

**Refresh tree** bypasses the two-minute memory cache. Both requests share GitHub rate limits. A failed refresh keeps the previous preview visible. Partial statistics describe only retained paths. GitHub truncation, invalid entries and [browser limits](docs/execution-modes.md) are reported separately.

### Preview an individual file

Select an eligible file to request its exact Git blob from GitHub. On small screens, use **Back to files** to return to the tree. **Copy contents** writes the full file to the system clipboard. Respect the repository license before copying or sharing.

The dashboard estimates eligibility from names, paths, modes and known sizes. It skips common secret files, dependencies, build outputs, binary formats, unknown sizes and unsupported types. Filename rules cannot identify every embedded credential. Only UTF-8 text is shown. Git LFS pointers are excluded. Source is never executed. Syntax coloring is for display only.

One uncached GitHub selection uses one API request. ZIP previews read local entries. Cached files can reopen for five minutes. The dashboard holds up to 30 files and 10 MiB of source bytes in memory, subject to [configured limits](docs/execution-modes.md). Clearing or replacing the repository, changing snapshots or reloading the page discards cached source.

### File Explorer

Select **Open File Explorer** on the dashboard or visit **File Explorer** in the sidebar. If only metadata is loaded, select **Load File Tree**. Dashboard and Explorer share the active file, search and expanded folders. Internal navigation preserves these in memory without GitHub requests. Open up to ten tabs. An expired tab offers an explicit reload. The tab menu closes other tabs or all tabs.

Use the toolbar to copy a selection or the full file, wrap lines, adjust font size, go to a line or expand the viewer. Breadcrumb folders reveal their tree entries. Drag the divider to resize or double-click to reset. On mobile use **Back to files**.

| Focus | Keyboard controls |
| --- | --- |
| File tree | Up and Down move between rows. Left and Right collapse, expand or move between levels. Home and End jump to the first and last visible rows. Enter activates a row. |
| File search | Escape clears filtering. |
| Viewer | Ctrl+F or Command+F opens literal search. Enter and Shift+Enter step through matches. Escape closes search. |
| Divider | Left and Right resize by 10 px. Home and End choose the bounds. Enter resets. |

CodeMirror 6 highlights JavaScript, JSX, TypeScript, TSX, Python, JSON, HTML, CSS, Markdown, Java, C and C++. Other eligible files use plain text, as do large files and files with unusually long lines. Highlighting does not verify the language or analyze dependencies.

### Source Analysis

Open eligible files, then choose **Analyze Loaded Files** in File Explorer or on the dashboard. A browser worker measures cached text without extra GitHub requests. You can navigate or cancel during processing. **Run Again** takes a new snapshot. **Clear Analysis Results** preserves the repository and open tabs.

The same action parses Python, JavaScript including JSX, TypeScript and TSX in a dedicated browser worker. Choose **Inspect** under **Syntax Analysis** or expand **Syntax Structure** in File Explorer. Select a named node or diagnostic to reveal its source. Other languages retain statistics. See [Tree-sitter setup and coverage](docs/tree-sitter.md).

Job progress includes skips and failures. Coverage counts only successes against eligible paths in the available tree. See the [analysis pipeline](docs/analysis-pipeline.md) for definitions and limits.

### Code Structure

Choose **Explore Symbols** after analysis to search named definitions by name, scope, kind or path. In File Explorer use **Outline** for the active file and **Symbols** for all analyzed files. Select a result to highlight its identifier. The [symbol extraction guide](docs/symbol-extraction.md) explains supported forms, partial results and limits.

Planned work includes dependency visualization, complexity metrics, what-if analysis and review of existing Dependabot alerts. Optional local AI assistance will come after the analysis data is ready.

### Graph Overview

Run analysis, then open **Dependency Graph**. Review incoming and outgoing file counts, expand a circular group for an example path and select a file to inspect it in File Explorer. The [graph engine](docs/graph-engine.md) uses retained imports and known targets. Coverage warnings identify partial results. An isolated file has no observed internal connections. Interactive visualization remains planned.

## Structure and stack

| Path | Role |
| --- | --- |
| frontend/src | React, strict TypeScript, Tailwind CSS and Lucide, served by Vite and checked with ESLint |
| frontend/public | Notices for distributed browser assets |
| backend/app/core | Pydantic Settings and root environment loading |
| backend/app/main.py | FastAPI application, project metadata and Uvicorn entry point |
| backend/app/api/v1 | Versioned JSON routes and Pydantic response models |
| backend/tests | Pytest and HTTPX in-process checks |
| docs | Architecture, roadmap, safeguards and developer handover |

One React interface will consume the same [data contracts](docs/data-contracts.md) in both [execution modes](docs/execution-modes.md). See the [architecture](docs/architecture.md) and [static deployment](docs/deployment.md).

## Windows quick start

Use PowerShell from the project root with Git, Python 3.14 and Node.js 24 LTS with npm 11. Tested with Python 3.14.2, Node 24.13.0 and npm 11.6.2. Installations require package registry access. No paid account, database, credentials or model is required.

### Install the frontend

Only Node.js and npm are needed to run the page from an existing checkout.

```powershell
npm.cmd ci --prefix frontend
if (-not (Test-Path frontend\.env)) { Copy-Item frontend\.env.example frontend\.env }
```

### Install the optional backend

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

The virtual environment can be used directly without activation. For runtime only, install backend/requirements.txt instead. Both lists use the Windows-tested version constraints in backend/requirements.lock.

### Frontend · terminal 1

```powershell
Set-Location .\frontend
npm.cmd run dev
```

Open [localhost:5173](http://localhost:5173). Vite fails if that port is occupied to keep the configured origin consistent.

### Optional backend · terminal 2

```powershell
Set-Location .\backend
.\.venv\Scripts\python.exe -m app.main
```

| GET | Expected result |
| --- | --- |
| [Project](http://127.0.0.1:8000/) | Project name, version and running status |
| [Health](http://127.0.0.1:8000/api/v1/health) | Healthy service and version |
| [Swagger UI](http://127.0.0.1:8000/docs) | Interactive development reference |
| [OpenAPI](http://127.0.0.1:8000/openapi.json) | Local JSON specification |

Stop each process with Ctrl+C. [FastAPI's default Swagger page](https://fastapi.tiangolo.com/how-to/custom-docs-ui-assets/) requests external assets. Use the JSON specification offline. The API itself and the landing page require no external runtime service.

### Configuration

The [frontend example](frontend/.env.example) contains public build settings. Browser mode is the default. Selecting local mode prepares a loopback origin but starts no connection. AI is disabled by default and the flag cannot activate a model. See [execution modes](docs/execution-modes.md) for limits and validation. Restart Vite or rebuild after changes.

The backend reads the optional root [.env.example](.env.example) copy named .env regardless of the shell location. Process variables take precedence. Restart after edits.

- APP_NAME and APP_VERSION identify the service. APP_ENV accepts development, test or production. Only development enables docs and permits DEBUG, which defaults to false.
- BACKEND_HOST must be loopback. BACKEND_PORT defaults to 8000. LOG_LEVEL controls Uvicorn logging.
- FRONTEND_URL is one local browser origin without a trailing slash. Keep it aligned with Vite. The frontend has no access to backend settings. Never put secrets in VITE_ variables.

### Validate from the root

Use default metadata for the response contract tests.

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend\tests
.\backend\.venv\Scripts\python.exe -m pip check
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend audit
```

## Privacy and participation

Keep code local. Never run imported code, install its dependencies or commit imported data. The application includes no analytics. Read the [security design](docs/security.md), [reporting guidance](SECURITY.md) and [responsible AI plan](docs/responsible-ai.md).

The [roadmap](docs/roadmap.md) puts browser ingestion and analysis before advanced backend features. See [contributing](CONTRIBUTING.md) for change and review expectations.

## License pending

The maintainers have not selected a project license. Public visibility does not grant general reuse or redistribution rights. See [third-party notices](THIRD_PARTY_NOTICES.md) for dependency terms.
