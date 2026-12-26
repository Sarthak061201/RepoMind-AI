# Public deployment proposal

No account, deployment, workflow or infrastructure has been created. Phase 2 proposes a preview. Phase 9 targets the usable non-LLM release.

## Static hosting decision

Prefer a static-only Cloudflare Pages project if free access remains available without payment details. The [official Pages limits](https://developers.cloudflare.com/pages/platform/limits/) list 500 builds per month, 20,000 site files and 25 MiB per asset on Free. These constrain deployed assets, separately from repositories fetched by visitors. Check [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) method-specific limits before choosing an upload method. No functions, paid upgrades, custom domain or paid APIs are required by this design.

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) is another candidate for a public repository on GitHub Free. Its [usage limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) include a soft 100 GB monthly bandwidth limit and restrictions on SaaS hosting. Consider it only for a permitted portfolio preview after reviewing the intended use. A project subpath also requires a matching Vite base.

Recheck terms, account eligibility, free quotas and card requirements before launch. No signup flow was tested. Reject trials or payment requirements. Keep local use available if no host qualifies.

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
- Future workers should load same-origin modules. Serve grammar binaries as application/wasm, verify asset paths and test CSP for WASM compilation. Evaluate isolation headers before using shared memory. Review each grammar's license and size.
- [GitHub REST supports CORS](https://docs.github.com/en/rest/using-the-rest-api/using-cors-and-jsonp-to-make-cross-origin-requests). Test each endpoint and redirect from the deployed origin. Archive and raw hosts may differ. Stop with a useful error when access is blocked.
- [REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) normally allow 60 unauthenticated requests per IP per hour. One request per file can exhaust this well before 2,000 files. The [Contents API](https://docs.github.com/en/rest/repos/contents) caps a directory listing at 1,000 entries. Check recursive tree truncation, bound concurrency and honor retry headers. Offer a partial result with explicit gaps or retry later.
- Bound transferred and decoded bytes separately. Parsing, graph layout and copies may consume much more memory than the source. Release buffers promptly. Handle storage quota errors without requiring persistence.
- Browser AI is an optional future evaluation. No model downloads or GPU are required for core use.

## Local installation

Follow the [Windows setup](../README.md#windows-quick-start) for the optional FastAPI environment. Select local only in a locally served build and match the frontend origin to the backend CORS setting. The service currently exposes metadata and health only.
