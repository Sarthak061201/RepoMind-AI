# Cloudflare Pages deployment

The [public preview](https://repomind-ai.pages.dev/) is live. Cloudflare Pages automatically builds main. Phase 2 is complete. Workspace changes reach production through the normal main branch deployment. No Cloudflare Workers, Pages Functions or backend are needed.

Vite bundles the [statistics worker](analysis-pipeline.md) into dist/assets/analysis.worker-*.js. Run npm run build and npm exec vite preview from frontend. Check the landing page creates no worker, then analyze loaded files and verify the same-origin JavaScript worker loads with no GitHub requests. If a CSP is configured, allow worker-src 'self' and keep external worker origins blocked.

The repository contains no deployment headers file or HTML CSP. No hosting changes are required. If a CSP is introduced, allow https://api.github.com in connect-src. Test the dashboard with a valid public URL after deployment. Expect a single metadata GET on a cache miss and possibly a browser CORS preflight. Redirects are rejected.

The production build also emits a dedicated zip.worker module and a lazy zipReader chunk. Check that neither is requested by the landing page or GitHub flow. Test a local archive containing stored and deflated entries in a browser with module workers, crypto.randomUUID and native deflate-raw streams. The only origin required for ZIP analysis is the static site. [Ingestion checks](repository-ingestion.md) require no server configuration changes.

## Build and review

From the repository root with Node 24 and npm 11, run:

```powershell
npm.cmd ci --prefix frontend
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```

Use frontend as the host project root, npm run build as the command and dist as the output directory. Publish only frontend/dist including notices. Serve over HTTPS with correct module MIME types. Keep index.html fresh and cache hashed assets. Review license status before publication.

Use [public defaults](execution-modes.md) with VITE_EXECUTION_MODE=browser and VITE_ENABLE_AI=false. Omit local URLs, tokens and backend variables. Review the compiled assets and network traffic for credentials, tracking and loopback requests. Restrict scripts and workers to trusted origins and allow only required connection targets. Never expose a local backend, model server or arbitrary URL proxy.

## Browser and network constraints

### Client-side routing

The app uses browser history at the origin root. Serve existing files first. Internally rewrite remaining HTML navigation requests to /index.html with status 200, preserving the requested path. Keep missing assets and API requests out of this fallback. A redirect to / would lose the active route. A subdirectory deployment also needs router path handling and a matching Vite base.

Before publishing, open /dashboard and /settings directly, refresh each and exercise Back and Forward. Verify an unknown path renders the application's 404 view. A static fallback may return HTTP 200 for that view. A host without rewrite support needs a separate routing strategy.

### Resource handling

- Test the [Vite build target](https://vite.dev/guide/build) in current Chrome, Firefox, Edge and Safari including mobile. Feature-detect workers, WebAssembly and optional storage. Explain missing capabilities and allow cancellation.
- Serve the [Tree-sitter runtime and four grammar files](tree-sitter.md) from dist/assets with application/wasm. Verify fingerprinted URLs and hashes. Landing, Help, Settings and viewing files should fetch no WASM. Analyze one supported language and check the worker fetches only the runtime and matching grammar. No external CDN or Cloudflare Worker is required.
- No application CSP is added here. When restricting worker scripts use same-origin scripts and wasm-unsafe-eval for WASM compilation where supported. Keep JavaScript unsafe-eval disabled. Verify response headers after publishing. Local preview checks do not establish production behavior.
- [GitHub REST supports CORS](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests). Test each endpoint and redirect from the deployed origin. Archive and raw hosts may differ. Stop with a useful error when access is blocked.
- [REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) normally allow 60 unauthenticated requests per IP per hour. One request per file can exhaust this well before 2,000 files. The [Contents API](https://docs.github.com/en/rest/repos/contents) caps a directory listing at 1,000 entries. Check recursive tree truncation, bound concurrency and honor retry headers. Offer a partial result with explicit gaps or retry later.
- Bound transferred and decoded bytes separately. Parsing, graph layout and copies may consume much more memory than the source. Release buffers promptly. Handle storage quota errors without requiring persistence.
- Browser AI is an optional future evaluation. No model downloads or GPU are required for core use.

## Local installation

Follow the [Windows setup](../README.md#windows-quick-start) for the optional FastAPI environment. Select local only in a locally served build and match the frontend origin to the backend CORS setting. The service currently exposes metadata and health only.
