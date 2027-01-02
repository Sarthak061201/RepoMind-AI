# Security design

## Current controls

[Source statistics](analysis-pipeline.md) use a fixed application worker URL. The controller sends only one validated source string and its ticket at a time. The worker treats text as data, loads only same-origin application code and fixed WASM assets, and returns measurements, bounded syntax metadata or fixed failure types. [Grammar provenance](tree-sitter.md) includes package revisions and digests. Repository paths cannot supply module URLs. [Symbol records](symbol-extraction.md) include bounded identifier names, parameter names and simple decorator markers. Bodies, default expressions, source excerpts and exception details stay out of worker replies. The controller checks allowed kinds, modifiers, source bounds, identities, parent relationships and result budgets. Search is literal and local. The worker uses fixed WebAssembly assets. See the [loader warning investigation](tree-sitter.md#loader-warning-investigation). User-facing warnings omit raw exceptions and source. Results stay in memory and are discarded on snapshot replacement, workspace disposal or reload. Cancellation terminates the worker immediately.

Both servers default to loopback. The API permits one configured local browser origin and GET for CORS, without credentials. CORS limits browser access to responses and provides no authentication. Keep the services off public networks. Development docs and optional debug output are disabled outside development. Leave debug off when handling sensitive data.

The workspace stores only interface choices in localStorage under `repomind.theme`, `repomind.sidebar`, `repomind.editor.fontSize`, `repomind.editor.wordWrap` and `repomind.editor.treeWidth`. Reset removes just these keys. Blocked storage leaves in-memory controls available. No repository data is saved.

There are no import endpoints, storage services, AI calls, application analytics or credential requirements. Ignore rules reduce accidental commits but cannot protect files already tracked. Inspect staged changes before publishing. Swagger UI loads third-party assets in development. Use /openapi.json to avoid those requests.

## Local archives and repository jobs

[ZIP validation and resource limits](repository-ingestion.md#zip-policy) apply before discovery and during streamed reads. Only authorized material belongs in the workspace. Archive entries never become filesystem paths or active pages. The worker uses a fixed local codec, checks CRC and exact output length, and rejects links. It never loads code from an archive. There is no upload endpoint. Discard the workspace to release the archive and derived records.

Repository and folder analysis require an explicit action after estimation. Each GitHub miss passes the same identity, eligibility and response checks as a preview. A quota restriction cannot trigger a provider change or automatic retry. Neither provider stores repository data in cookies, IndexedDB or localStorage.

## Public and local boundaries

Repository URL validation is local and limited to 512 input characters. It accepts only github.com and www.github.com over HTTPS, supplying HTTPS when omitted. Explicit ports, credentials, encoded paths, backslashes, dot segments, extra path components, queries, fragments and known GitHub site routes are rejected. The site route list is a heuristic. A syntactically valid path may still point to a missing, private or non-repository page.

The dashboard keeps the entry in component memory. It never includes the value in route parameters, telemetry, logs or preference storage. Do not paste credentials. Input containing @ is discarded. Only a validated canonical address can be opened or copied from the preview. Opening sends a request to GitHub. Copying may leave the address in system clipboard history even after clearing the form.

The page reads public Vite settings only. In browser mode the local API origin is null. Local mode accepts loopback origins only. Neither setting initiates a request. Keep FastAPI and any future local model server private. Never add the public site to local CORS defaults.

Only explicit loads, refreshes and retries can request metadata. The browser sends encoded owner and repository segments to https://api.github.com/repos/{owner}/{repo} without credentials, referrer or HTTP caching. Redirects are blocked. GitHub sees the repository identity, origin and client network address. The client checks public visibility, identity and exact HTTPS GitHub links before displaying results. Descriptions and topics are text. Metadata retrieval does not download or execute files.

Load File Tree sends the validated repository identity and encoded default branch to the fixed Git Trees endpoint. Requests share quota enforcement with metadata. The streamed body is capped before JSON parsing. The client ignores entry URLs. It rejects absolute paths, traversal, empty segments, backslashes, controls, unsupported modes and conflicting entries. Names are rendered as text and indexed in Maps. Tree retrieval fetches no symlink targets, submodules or file contents. Search is local and literal. Trees stay in workspace memory across internal navigation. Clear or reload to discard them.

Selecting an eligible regular file sends the public owner, repository name and tree-provided blob SHA to GitHub. No returned URL or file reference is followed. Only known-size 100644 and 100755 entries in the active tree qualify. The case-insensitive filter excludes .env variants, credential and key names, dependency and tooling paths, lockfiles, generated patterns, binary formats and unsupported types. These are heuristics. Ordinary source files can contain embedded credentials. Review only authorized repositories.

The reader caps response bytes, verifies the tree size and rejects invalid UTF-8, binary controls and Git LFS pointers. HTML, scripts and Markdown are displayed as plain text. The app does not log, persist, execute or transmit source to other services. The memory cache expires after five minutes and closing the preview cancels active work. Explicit copying may leave text in clipboard history. Public access grants no blanket redistribution rights.

The read-only explorer uses local CodeMirror modules with readOnly enabled and editable disabled. File names, tab identities, search terms, text, selection positions and folder state are never persisted by the app or placed in the route. Opening a tab cannot bypass eligibility or trigger automatic refetch on expiry. Search is literal and local. No language server, CDN, HTML execution or external resource resolution is enabled. The active editor is destroyed on expiry and unmount.

Errors expose controlled messages. A 404 can indicate missing or inaccessible content. A 403 requires rate-limit evidence before being treated as throttling. Respect 429 and visible retry instructions. A five-minute memory cache holds at most 20 successful results. No repository data goes to persistent app storage, telemetry or FastAPI. Public visibility does not imply redistribution rights.

Keep browser data in memory by default. Before enabling IndexedDB, require retention controls, handle eviction, isolate snapshots and offer deletion of persisted records and caches. Avoid repository identifiers in public URLs, analytics and logs. Cancel outstanding requests and release worker buffers on deletion.

## Additional requirements for future server-side handling

- **Untrusted input.** Treat files, comments, manifests and filenames as data. Never import modules, execute scripts or hooks, install dependencies or follow repository-provided commands. Escape rendered text and bound file sizes, parsing time and memory.
- **ZIP extraction.** Validate signatures, entry count, nesting, compression ratio and actual bytes written. Reject absolute paths, traversal, device names, alternate streams, links and normalized path collisions. Resolve every target inside a fresh private directory, prevent overwrites and remove partial output on failure. Follow [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- **Access.** Require authorization for each repository and alert scope. Restrict hosts and redirects, prefer read-only grants, respect GitHub terms and never republish private content. [GitHub REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) typically allow 60 public requests per IP per hour without authentication or 5,000 per authenticated user per hour. Inspect response headers, respect secondary limits and Retry-After, and stop on revoked access.
- **Credentials.** Prefer short-lived credentials and an OS credential store. Keep tokens out of client bundles, URLs, tracebacks, logs and Git. Revoke exposed grants. Validate every request against explicit types, lengths, allowed operations and repository ownership.
- **Storage and deletion.** Keep each snapshot in a private per-user area outside the checkout and web root. On deletion cancel jobs and remove archives, source, metadata, graphs, caches, temporary files and future indexes. Verify cleanup, report failures and allow retry. Set retention rules for backups before creating them.
- **Audit.** Record action, time, opaque resource ID and outcome with bounded retention and access controls. Exclude source, full paths, prompts, secrets and unnecessary personal data. Include audit identifiers in deletion reviews.
- **Dependencies.** Review lock diffs, license files and advisories on every update. Run npm audit and check exact Python releases against PyPI advisory data. Registry checks disclose package metadata. Investigate findings before upgrades and rerun tests. A clean scan cannot establish safety.
