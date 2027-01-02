# Repository ingestion

Use only repositories and archives you are authorized to analyze. A public repository can still restrict copying and redistribution. This feature requires no account, server, model or paid API.

## Choose a source

- **GitHub Repository** accepts a public repository homepage. Load Repository checks the live public identity. Load File Tree requests the recursive default-branch tree. Review analysis jumps to the estimate. Neither operation downloads source blobs.
- **Upload ZIP** accepts one local .zip file by drop or file picker. Choose Load ZIP Repository to inspect it. The File stays in the browser. No repository contents go to GitHub, FastAPI, analytics or a model. The browser still loads application assets from the site.
- Switching sources, replacing the repository, clearing the workspace or refreshing the browser discards the active snapshot. Internal route changes preserve it. Clear Analysis Results keeps the tree, archive and bounded preview cache.

## Data flow

```mermaid
flowchart TD
  G[Public GitHub metadata and recursive tree] --> W[Workspace snapshot]
  Z[Local File] --> I[Dedicated ZIP worker]
  I -->|Validated inventory| W
  W --> P[Eligibility and deterministic plan]
  P -->|Explicit start| Q[Queue of references]
  C[Preview cache] -->|Analyze Loaded Files| Q
  Q -->|One reference| A[Acquisition]
  C -->|Matching entry| A
  G -->|Quota checked raw blob| A
  I -->|One streamed entry| A
  A -->|One validated UTF-8 string| B[Analysis worker]
  B -->|Statistics, syntax and symbols| R[Bounded results]
  R -->|Advance| Q
  R --> D[Dashboard and Explorer]
  D -->|Open preview| C
```

The [source provider](../frontend/src/services/ingestion/repositoryProvider.ts) binds an inventory to one snapshot. The GitHub adapter uses the existing GitHub client and checks node membership, repository visibility and identity. The ZIP adapter uses a worker with a private path-to-entry map. Both reuse the tree builder, eligibility rules, strict UTF-8 decoding, binary and Git LFS checks. Imported scripts, markup and configuration are data. File names and source never select code, worker URLs or WASM modules.

### Analysis choices

**Analyze Loaded Files** measures cached previews only. It makes no GitHub calls. **Analyze Repository** uses the full known eligible inventory. Choose a directory in Scope for **Analyze Selected Folder**. A folder matches its exact path followed by a slash. The [planner](../frontend/src/services/ingestion/plan.ts) orders cache hits first, then grammar support, source files and conventional source directories, with a deterministic path tie-break. This ordering makes no claim about importance.

The estimate shows eligible bytes, grammar coverage, cache hits, potential calls and how many files fit. One job runs at a time. The [controller](../frontend/src/services/analysis/analysisController.ts) holds references and asks for another file only after the previous reply or acquisition failure. It discards temporary strings after dispatch. Only preview actions populate the editor cache. Explorer opens ZIP definitions locally. GitHub definitions outside the cache require **Reload Source**. A fresh analysis replaces the last run.

### GitHub requests

Metadata and tree cache misses normally cost one GET each. Each additional uncached source uses a single raw Git blob GET. No tokens, proxies, archive downloads, recursive subtree retries or quota probes are used. Visible response headers update a page-wide budget shared with manual reads. The client debits at dispatch, including cancelled requests, and keeps five known requests for browsing. Missing quota starts with at most five blob requests. A plan never expands in the background. A later explicit continuation can use newly known capacity.

The browser may also send CORS preflights. Other users of the same network address can consume quota. The client checks again before each request and respects visible Retry-After and reset times. A restriction stops processing. Check budget recalculates from local state without contacting GitHub. Wait for the deadline, then explicitly continue or choose a local ZIP. See [GitHub REST guidance](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api).

### ZIP policy

The pinned [zip.js reader](https://gildas-lormeau.github.io/zip.js/api/classes/ZipReader.html) supports seekable Blob reads, strict inventory validation, per-entry streaming, CRC checks and cancellation. This avoids a separate central directory implementation around a streaming inflater. See the [upstream security guide](https://github.com/gildas-lormeau/zip.js/blob/master/SECURITY-GUIDE.md) and [redistribution notices](../THIRD_PARTY_NOTICES.md). The custom core uses browser compression streams with worker spawning and codec WASM disabled. Deflated entries require native deflate-raw decompression.

The worker accepts regular stored and deflated files and directories. It rejects encrypted entries, ZIP64 entries, uncertain or conflicting structure, links and special file attributes. It checks path components, controls, traversal, absolute and drive paths, backslashes and Unicode NFC duplicates. A single common wrapper is removed unless it would conceal excluded paths. Empty directories are preserved. Finder and Windows metadata is ignored after limits and path checks. Nested archives are never unpacked.

| Default boundary | Behavior |
| --- | --- |
| 50 MiB upload, 50 MiB declared expansion | Reject oversized archives before reading entry contents. Include excluded entries in inventory accounting. |
| 5,000 entries, 2,000 regular files, 4,000 tree nodes | Count directories and inferred parents where applicable. Reject an over-limit ZIP. GitHub can return a partial tree. |
| 64 path segments, 4,096 UTF-16 units per path, 1 million combined | Bound inventory names and retained tree paths. |
| 100 to 1 expansion per entry | Check declarations and the output ceiling before accepting each chunk. |
| 512 KiB per source, 50 MiB per analysis | Exclude oversized files. Reserve the entire expected size before each attempt, including cache hits. Cap output at the reservation and verify actual size. |
| 30 previews, 10 MiB, five minutes | Evict by recency or expiry. Up to ten editor tabs. |
| 2,000 file summaries, 50 general warnings | Maintain full outcome counts with bounded detail. |
| 4,500 preview nodes, 600 diagnostics | Trim validated details across files while keeping syntax counts. |
| 500 symbols or 768 KiB per file, 5,000 symbols or 6 MiB per job | Preserve retained records and flag partial extraction. Continue measuring text. |

See [limits](../frontend/src/services/ingestion/ingestionLimits.ts) and [build settings](execution-modes.md). These are input and result bounds. Browser heap also includes compressed data, JS strings, structured clones, editor state, decompression buffers, parser trees and WASM memory. On constrained devices, use a smaller archive or select a folder. An individual preview is a separate bounded read. Reopening a preview does not enlarge an analysis budget.

### Progress and recovery

The worker measures all valid text. Python, JavaScript including JSX, TypeScript and TSX also receive syntax and symbol processing. Unsupported syntax, parser errors and symbol limits leave line counts usable. Statistics count logical lines, including blank lines. [Pipeline definitions](analysis-pipeline.md) cover terminators and columns.

Job progress counts measured, skipped and failed files against the plan. Coverage counts unique measured files divided by known eligible regular files across the tree, even in folder mode. An empty selection has no work. A truncated tree always remains partial. A 100% job can still have missing files, incomplete syntax coverage or partial symbols.

Cancel Analysis aborts acquisition, releases pending references and terminates the analysis worker. The opened ZIP remains available for preview and manual continuation. Cancel import terminates inspection and discards the selection. The source timeout is 20 seconds and the analysis watchdog allows 30 seconds per file. A failed ZIP worker may require clearing and reopening the archive.

Continue Analysis requires the same repository, snapshot and scope. It retains completed statistics, restores result budgets and excludes successful paths. Attempted bytes remain charged even on failure or cancellation. Counts for the new plan include retained successes and new work. Elapsed time describes the latest attempt. To retry parser failures on already measured files, clear results and start a fresh job. Nothing resumes automatically or persists across a page reload.
