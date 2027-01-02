# Source analysis in the browser

The [repository ingestion guide](repository-ingestion.md) covers repository and folder analysis for GitHub and local ZIP inputs. These modes reuse the same controller and worker as the cache-only mode below.

For cache-only analysis, open eligible files, then choose **Analyze Loaded Files** on the dashboard or in File Explorer. **Run Again** measures the current cache from scratch. Closing a tab leaves its cached text available until eviction or expiry. Files opened during a job join only a subsequent run.

```mermaid
flowchart LR
  UI[Dashboard and File Explorer] --> W[Repository workspace]
  W --> C[Source cache]
  W --> A[Analysis controller]
  C -->|Snapshot references| Q[Bounded FIFO queue]
  W --> P[Repository or folder plan]
  P --> Q
  A -->|One uncached planned path| S[GitHub or local ZIP provider]
  S -->|Validated text or error| A
  Q -->|Next path| A
  A -->|Read one matching entry| C
  C -->|Text or cache miss| A
  A -->|PROCESS_FILE| B[Dedicated module worker]
  B -->|FILE_COMPLETED or FILE_FAILED| A
  A --> R[Current progress and source statistics]
  R --> UI
```

## Scheduling and lifetime

The [controller](../frontend/src/services/analysis/analysisController.ts) belongs to the workspace above the router. Only analysis views subscribe to its progress. Each explicit nonempty run starts one same-origin worker. The cache-only queue takes unique paths in cache iteration order, least recently used first. It stores metadata, including the cache key and fetch timestamp. Dispatch checks both again without renewing the entry. Expired, evicted or replaced entries become skips. Only an explicit repository or folder run can acquire additional sources. The controller reserves bytes before each read. It publishes intermediate repository snapshots at most once per 80 ms and terminal results immediately.

The source service admits regular, eligible Git blobs only after UTF-8, size, binary and LFS checks. Sensitive paths, symlinks, submodules and excluded file types stay outside the cache. Defaults are 512 KiB per file, 50 MiB aggregate, 30 entries and 10 MiB cached for five minutes. The queue respects the lower applicable budgets. Only the active string is cloned to the worker. Encoding happens there, so the viewer keeps its original string and no transferable copy needs to be created on the UI thread.

## Messages and recovery

[Protocol](../frontend/src/workers/workerProtocol.ts) file messages carry jobId, repositoryId, treeSha and path. PROCESS_FILE supplies text. FILE_COMPLETED carries numeric measurements, a syntax result and a separate validated symbol result. Each ticket identifies its blob. Unsupported syntax and parser failures preserve measurements. FILE_FAILED advances to the next entry with a safe warning. Unsupported input yields a generic ERROR. The controller checks the response shape, current ticket and byte count. Late and duplicate tickets cannot contribute statistics.

Cancel Analysis stops scheduling, detaches handlers, clears the pending queue and watchdog, and immediately terminates the worker even during synchronous computation. Normal completion releases the same resources. Startup errors, invalid responses, runtime errors and a 30-second response timeout stop the run with a warning. Prior successes remain visible. Retry starts a fresh worker. There is no main-thread processing fallback.

Navigation preserves jobs. Changing or clearing the repository, replacing the snapshot or unmounting the provider drops the job and summary. Refreshing an unchanged complete tree preserves them. Clear Analysis Results discards only the run. Only the latest run is held in memory.

## How to read the results

- Job progress divides successful, skipped and failed files by the original queue size. Unfinished files after cancellation or worker failure do not advance progress. The elapsed clock does not drive progress.
- Coverage divides successful unique paths by known eligible regular files. Zero eligible paths give zero coverage. A partial tree always yields partial results even at 100% known coverage. Name and size eligibility can include files later rejected during retrieval. For example, finishing four of four queued files covers only four of eighty eligible files, or 5%.
- File counts by language and extension use the same filename inference as the viewer. Unknown languages appear under Other. Missing extensions have a separate bucket. Counts describe processed files only.
- [Measurements](../frontend/src/services/analysis/sourceStatistics.ts) count UTF-8 bytes and Unicode code points, including terminators. LF, CR and CRLF each end one logical line. Empty text has zero lines and a final terminator adds no extra line, matching the source preview. Whitespace-only lines are blank under JavaScript trim rules. Non-empty lines can include comments and prose.
- Longest and mean line lengths use code points excluding terminators, including whitespace. Empty input gives zero for both. Tabs count as one character. The summary tracks the largest file in bytes and the file with most logical lines, retaining the first on ties.

## Scope

The same worker now runs [Tree-sitter syntax processing](tree-sitter.md) after measurement for supported files. It loads only the required grammars and publishes bounded metrics, diagnostics and named-node previews. No syntax parser is needed for unsupported formats. [Named symbols](symbol-extraction.md) come from the same live tree after syntax inspection. The worker releases its symbol cursor and extracts [imports](dependency-analysis.md) before deleting the tree. Failed extraction preserves the syntax summary and source measurements.
