# Shared analysis contracts

The source of truth is [repository.ts](../frontend/src/types/repository.ts), [graph.ts](../frontend/src/types/graph.ts), [analysis.ts](../frontend/src/types/analysis.ts) and the [provider interface](../frontend/src/services/interfaces/repository-analyzer.ts). These are compile-time agreements. Future adapters must validate external JSON and worker messages at runtime.

## Identity and files

[RepositoryIdentity](../frontend/src/utils/githubUrl.ts) describes the address supplied by a user. The parser returns either an error for display or owner, name, identifier (owner/name) and canonical URL. The identifier preserves case and is separate from RepositoryMetadata.id. The preview has no verified visibility, revision or analysis timestamp.

GitHubRepositoryDetails represents live public metadata. The adapter validates the response against the requested identity, preserving the spelling returned by GitHub, numeric ID, canonical links, visibility, status flags, topics and timestamps. Description, primary language, default branch, recognized license, last push and subscription count can be unavailable. Stars and forks are counts. Watchers come from subscribers_count. Open issues include pull requests. sizeKB is the size reported by GitHub in KB, separate from download bytes. fetchedAt records local receipt in UTC. No revision or analysis timestamp is inferred.

Quota headers belong to the request. Cached results retain fetchedAt and omit quota. Missing headers remain unknown. Reset epochs convert from seconds to milliseconds.

[RepositoryTree](../frontend/src/types/repositoryTree.ts) describes the observed default branch at fetchedAt. treeSha identifies the Git tree. commitSha stays null because Git Trees does not identify the commit. rootNodes and preorder nodes share objects. Paths serve as stable IDs within the tree. Depth starts at zero for root entries. Folder depth counts levels starting at one. Inferred parents have null mode and SHA.

TreeNode extends RepositoryFile with folder children and leaf kinds for symbolic links (120000 blobs) and submodules (160000 commits). Regular blobs use 100644 or 100755. Directories use 040000. inferredType is a filename heuristic and language remains null. Only regular files contribute to extension frequencies and known bytes. Unknown sizes are counted separately. truncated reflects GitHub, localLimit records browser bounds and partial also covers malformed or conflicting entries. skippedEntries counts observed omissions only.

[FileEligibility and SourceFile](../frontend/src/types/source.ts) describe local selection decisions and retrieved UTF-8 text. Eligibility is based on metadata. Each regular file contributes once to the summary. Links and submodules appear separately in structure statistics. Partial trees provide partial counts. Text validation can still reject a candidate after retrieval.

SourceFile carries repository identity, tree SHA, blob SHA, relative path, filename, extension, inferred type, text, actual UTF-8 byte length and retrieval time. Neither SHA identifies a commit. Line counts treat CRLF as one break, count an unterminated last line and return zero for empty files. The independent source state reports idle, loading, success, blocked, error, expired or cancelled. No analyzer events are emitted.

Workspace tabs reference TreeNode objects scoped to the active repository and tree snapshot. Full paths distinguish identical names. The active node comes from SourceState. A successful selection references one SourceFile. Expiration releases the source and leaves a reloadable tab identity. Position stores numeric anchor, head, top and left offsets only. Closing a tab removes its position. Resetting a snapshot removes all positions. These are temporary interface details outside the analysis contracts.

RepositoryMetadata identifies an immutable snapshot. Preserve its source (github, zip or local), name, available owner, description, URL, default branch, primary language and resolved commit SHA. Use a stable opaque snapshot ID derived from source identity and revision or content digest. Never use a mutable branch name alone. Both analyzedAt fields carry the same UTC ISO 8601 completion timestamp.

RepositoryFile describes a discovered file or directory. Normalize separators to forward slashes, preserve case, omit the leading slash and reject traversal, absolute paths, empty segments and collisions. Keep the final segment as name and the relative container as parentPath, null for root entries. Extensions omit the dot. Size is bytes, null for directories or unknown sizes. Do not expose machine paths.

Entry, node and edge IDs are opaque and unique within their respective collections in a snapshot. Derive them deterministically from normalized paths, symbol kind and location, or endpoint IDs and relation kind. Distinguish duplicate symbols and parallel edges. Do not use array offsets or display labels as identity.

## Snapshot providers

[RepositoryProvider](../frontend/src/services/ingestion/repositoryProvider.ts) exposes kind, normalized tree, selection checks, asynchronous read with an AbortSignal and disposal. A GitHub snapshot uses numeric repositoryId and a validated treeSha. A local snapshot gets a new zip-prefixed UUID per import with null owner, branch, treeSha, commitSha and blobSha. Local nodes have a local marker and null Git mode and SHA. A path within that snapshot identifies the entry. Cache keys, worker tickets and symbol IDs carry the same identity. The worker rejects mixed Git and ZIP tickets.

## Source runs

SourceRun identifies one job by jobId, repositoryId and treeSha. It records epoch milliseconds for start and end, monotonic elapsed milliseconds, queued and terminal counts, known eligibility, percentages, partial status, warnings and FileStatistics without source. The statistics stage maps all terminal paths to the progress component's processedFiles field. SourceRun.processedFiles counts successes alone. The [protocol](../frontend/src/workers/workerProtocol.ts) validates tickets and numeric replies at runtime. See [definitions](analysis-pipeline.md). An absent scope means cached files, an empty scope selects the whole repository and a relative directory selects descendants. The run tracks acquisition or processing phase, retrieved files, reserved bytes, request count and file issues. A successful file records ingestion and statistics separately from parsing and symbols. A continuation can provide validated remaining symbol count and bytes on the first ticket. The future graph provider's AnalysisResult stays separate.

## Syntax results

Every file ticket includes blobSha alongside job, repository, tree and path. PROCESS_FILE carries a last-file flag for parser disposal. FILE_COMPLETED preserves Measurements and includes a [FileParsingResult](../frontend/src/types/parsing.ts). Unsupported files and failures have distinct variants. Failure reasons distinguish runtime, grammar and parse stages. A skipped cache entry has no parsing result.

Parsed and parsed-with-errors carry counts, root type, bounded diagnostics and a flat preorder preview with depth. The file owns all ranges. Offsets and columns are UTF-16 in LF-normalized text, zero-based with an exclusive end. parseMs measures the parse call. initMs includes runtime and grammar readiness, parser setup and normalization. ParsingSummary aggregates known support, loaded support, recovery, success, failure, visited counts and parsing duration. See [syntax coverage](tree-sitter.md).

## Symbols

FILE_COMPLETED also carries [FileSymbolResult](../frontend/src/types/symbols.ts). Extracted and partial variants include retained items, bounded warning codes, encoded byte accounting and extraction duration. Unsupported, skipped after parser failure and failed extraction are distinct states. SourceRun.index references the current items and summarizes kinds and file outcomes. The [symbol protocol](symbol-extraction.md) uses snapshot-specific deterministic IDs, parent IDs, zero-based UTF-16 declaration and name ranges, modifiers and bounded parameter metadata. A signature has its own location and does not increment the implementation count.

## Graph and counts

GraphNode represents a file, module, function, class or external dependency. A known filePath refers to a file entry. GraphEdge connects existing node IDs. The source imports, calls, extends, contains or depends on the target. Metadata holds optional scalar annotations. DependencyGraph can be empty or cyclic.

RepositoryStatistics counts discovered files and directories separately. skippedFiles is a subset of totalFiles. Count lines in processed text and files per detected language. dependencyCount counts non-containment edges. Unknown line totals are null. Partial results describe observed coverage only.

## Provider lifecycle

The reusable [AnalysisProgress component](../frontend/src/features/analysis/AnalysisProgress.tsx) consumes the existing AnalysisProgress snapshot and an optional onCancel callback. Idle renders nothing. Supply currentStep for specific substeps such as “Completing analysis” during analyzing. Missing or invalid percentages use an indeterminate native progress bar. Unknown totals show only processed counts. Terminal states remove the cancel control and announce the outcome. Providers must supply safe messages. The dashboard metadata loader never emits analyzer events.

1. Read AnalyzerCapabilities for execution mode, supported sources, languages and private access. AnalysisRequest supplies a GitHub URL and optional ref or an opaque local input ID. AnalysisOptions may tighten configured limits.
2. Call analyze with an optional progress callback and AbortSignal. Check cancellation before work and between batches. Stop queued work, release resources and emit one terminal status.
3. AnalysisProgress moves from idle through validating, fetching, parsing and analyzing as applicable. Report currentStep, processed file count, total and optional message. Percentage ranges from 0 to 100. Use null for indeterminate totals or percentages.
4. Resolve completed runs with AnalysisResult containing metadata, inventory, graph, statistics, warnings and time. Set partial when relevant data was skipped or unavailable. Include a warning code, safe message, severity and optional path. Completion describes the run, not guaranteed graph completeness.
5. Reject unusable runs with AnalysisError and failed status. Cancellation uses cancelled for both code and status. Surface safe messages and retryability. Never expose stack traces or tokens. TypeScript does not enforce promise rejection shapes, so narrow unknown errors at the boundary.

Omit optional fields when inapplicable. Use null for explicitly unavailable values and zero only for a measured zero. Do not invent edges, counts or source references.
