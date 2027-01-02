# Architecture

The [Cloudflare Pages preview](https://repomind-ai.pages.dev/) serves the React workspace. In Phase 3 the dashboard uses [repositoryService](../frontend/src/services/github/repositoryService.ts) for explicit loads. The service validates input, deduplicates in-flight loads and maps untrusted JSON into live details. The [GitHub client](../frontend/src/services/github/githubClient.ts) uses native fetch for GET https://api.github.com/repos/{owner}/{repo} and translates HTTP failures into safe errors.

[RepositoryWorkspaceProvider](../frontend/src/workspace/RepositoryWorkspaceProvider.tsx) mounts above the History API router. Its [workspace store](../frontend/src/workspace/workspace.ts) coordinates metadata, tree and source services. React views subscribe using useSyncExternalStore. Dashboard, Explorer, Settings, Help and planned pages can unmount without disposing repository state. Browser reload starts a fresh workspace.

The provider owns a case-insensitive, five-minute cache of up to 20 successful responses. Refresh bypasses it. Clearing or unmounting discards it. Editing, replacement, cancellation, timeout (15 seconds by default) and unmount abort active work. Aborted responses cannot publish results. A page-level retry deadline survives dashboard navigation without retaining repository identity.

## Repository providers

[Browser ingestion](repository-ingestion.md) normalizes GitHub trees and local ZIP inventories into the same workspace model. The workspace owns exactly one source provider, an independent editor cache and a controller above the router. ZIP inspection and entry reads run in a dedicated worker. Only the active analysis worker receives decoded text for repository processing. The dashboard and Explorer consume the same validated results. Switching providers disposes the previous snapshot and aborts pending work.

## Public directory preview

After metadata succeeds, [repositoryTreeService](../frontend/src/services/github/repositoryTreeService.ts) uses the shared client for one GET /repos/{owner}/{repo}/git/trees/{encodedDefaultBranch}?recursive=1. GitHub accepts a ref directly, including a slash encoded as %2F. This avoids branch or commit lookups. Requests share quota deadlines and use a 20-second tree timeout. No background traversal occurs.

The [builder](../frontend/src/utils/buildFileTree.ts) indexes paths in a Map. It checks ancestors before insertion, synthesizes missing folders and fills their fields when explicit entries arrive. Folders sort first. Iterative preorder traversal creates a flat display order. Local literal search scans it backwards to include ancestors. Clearing search restores the expansion set. The dashboard renders one page of visible rows.

Tree cache keys include repository ID, full name and case-sensitive branch. Results can be reused for two minutes, with FIFO eviction above three trees or 6,000 nodes combined. Refresh bypasses the cache. Editing the repository address or unmounting the application cancels work. Clear drops all workspace caches. The metadata and tree lifecycles are independent of analyzer progress.

## On-demand source preview

The shared workspace owns a [source service](../frontend/src/services/github/sourceService.ts) per snapshot. Selection checks the current public repository and node membership before consulting the cache. The [eligibility utility](../frontend/src/utils/fileEligibility.ts) also drives the local summary. No source requests occur on tree load, folder expansion or search.

A cache miss uses GET /repos/{owner}/{repo}/git/blobs/{blobSha} with GitHub's [raw response media type](https://docs.github.com/en/rest/git/blobs#get-a-blob). The same client enforces quota deadlines for metadata, tree and blob requests. The reader checks declared and streamed sizes and decodes strict UTF-8. Only validated text is cached. The preview renders bounded chunks in a preformatted text element.

Selecting a different file or closing the preview cancels pending work. Disposing the tree also clears cached source and expiry timers. An unchanged complete tree SHA retains node identities. Changed or partial snapshots invalidate tabs and previous source references. Failures leave metadata and the tree available for independent retry. Background processing never prefetches source.

## File Explorer

The /explorer route loads lazily. The dashboard and file panel share TreeFiles, including bounded pages, local filtering and keyboard navigation. The Explorer mounts one CodeMirror 6 view for the active file. Switching tabs or routes destroys the editor and saves only numeric selection and scroll offsets. The source service owns the only source cache. Tab activation is cache-only, so evicted entries require explicit reload.

State and view extensions disable editing. Local dynamic imports select Lezer grammars for JavaScript/JSX/TypeScript/TSX, Python, JSON, HTML, CSS, Markdown, Java and C/C++. Language modules may share grammars, particularly Markdown and HTML. The editor starts with plain text and retains it if language loading fails. Literal search is scoped to this editor. Display parsing emits no analysis events.

## Source statistics

A single [analysis controller](../frontend/src/services/analysis/analysisController.ts) in the shared workspace schedules cache-only, repository and folder runs on a lazy dedicated module worker. Its separate subscription keeps file progress updates local to analysis controls. Dashboard and Explorer share cancellation, results and coverage. See the [pipeline diagram and lifecycle](analysis-pipeline.md).

## Syntax processing

The [Tree-sitter integration](tree-sitter.md) adds a lazy WebAssembly runtime and four fixed grammar assets inside the analysis worker. The controller validates bounded syntax results before publication. The read-only viewer checks file and snapshot identity before converting ranges to temporary CodeMirror decorations. Display highlighting remains independent.

## Symbol extraction

After syntax inspection, the same worker uses the live tree for [bounded symbol extraction](symbol-extraction.md) before cleanup. A cursor and lexical scope stack produce flat records in source order. The controller validates their ancestry and builds a transient index in the current analysis snapshot. Dashboard totals, the active-file outline and workspace search share these records. Navigation selects cached text by identity and reuses the read-only editor.

## Planned processing

FastAPI independently serves project and health JSON. The diagram shows the proposed processing paths. The full graph analyzers and AI layer remain planned.

```mermaid
flowchart TD
  U[User] --> R[React frontend]
  subgraph Browser [Public browser mode]
    G[GitHub repository retrieval] --> F[Browser file processing]
    F --> W[Tree-sitter WASM]
    W --> B[Graph processing]
  end
  subgraph Local [Full local mode]
    A[FastAPI] --> P[Local repository processing]
    P --> T[Python Tree-sitter]
    T --> N[NetworkX]
  end
  R -->|Browser| G
  R -->|Local| A
  B --> D[Analysis results]
  N --> D
  D --> V[Interactive visualization]
  subgraph Future [Optional AI by Developer 2]
    I[Optional AI integration] --> M[Local or browser-based LLM]
    M --> E[Evidence-based explanations]
    E --> C[Responsible AI verification]
  end
  D -.-> I
  C -.-> V
```

## One interface, two providers

Developer 1 owns retrieval, analysis, visualization, privacy, authorized alert access, integration boundaries and deployment. Future providers implement [IRepositoryAnalyzer](../frontend/src/services/interfaces/repository-analyzer.ts) and return [shared results](data-contracts.md). React views consume those results independent of the provider. No adapter should contact the other mode automatically.

- **Browser first.** Validate an authorized public GitHub URL, resolve the revision and retrieve permitted contents within API and memory budgets. Filter files before parsing. Use Web Workers for Tree-sitter WASM and graph processing, with Graphology as a candidate. Report progress, handle cancellation and surface incomplete coverage. Keep repository data in memory. See [deployment constraints](deployment.md).
- **Full local.** FastAPI will manage authorized private inputs, ZIP files and larger jobs within device limits. Python Tree-sitter and NetworkX will operate on private snapshots with SQLite metadata. Plan complete deletion of snapshots and derived data.
- **Presentation.** Map results to React Flow views, file exploration, read-only source, statistics and impact previews. Preserve usable results on partial failure. No renderer-specific state belongs in the contracts.

## Dataset and evidence

Each authorized repository supplies the dynamic dataset. Scope files, symbols and import relationships to one immutable revision or archive digest. Keep existing authorized alert provenance and timestamps separate. Static analysis produces the graph. A dependency from A to B means changes to B may affect A. Walk reverse dependency edges with cycle detection for potential impact. Containment alone does not prove a dependency.

Dynamic imports, reflection, unsupported frameworks and unresolved symbols can leave gaps. Preserve warnings and source spans. Static reachability cannot establish runtime effects.

## Optional explanations

Developer 2 will interpret available evidence using optional local or browser inference. Generated claims cannot silently create graph edges. Verify references and ownership, respect access boundaries and retain human review. See the [handover](ai-handover.md) and [responsible AI plan](responsible-ai.md).
