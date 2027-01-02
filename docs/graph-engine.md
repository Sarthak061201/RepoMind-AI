# Repository dependency graph

**Phase 5 in progress.** After analysis, open **Dependency Graph**. The overview shows observed internal connections. Expand a circular group to see one actual directed cycle and its full membership. Follow a path label in a file list to open the Explorer dependency panel. GitHub files outside the cache require explicit source retrieval.

## From a snapshot to a graph

```mermaid
flowchart LR
  A[GitHub or ZIP snapshot] --> B[Existing analysis worker]
  B --> C[Validated file results]
  C --> D[Resolved dependency index]
  C --> E[Settled source run]
  D --> E
  E --> F[Portable FileGraph]
  F --> G[Runtime adjacency indexes]
  G --> H[Components and metrics]
  H --> I[Graph Overview]
  I --> J[File Explorer]
```

The [analysis controller](../frontend/src/services/analysis/analysisController.ts) validates worker tickets against the job and snapshot. It reports the known regular file count and tree completeness alongside [import coverage](dependency-analysis.md). The graph uses no raw source or repository provider. The route loads on demand. [graphFor](../frontend/src/services/graph/overview.ts) waits for settled results, including cancellations and failures. A WeakMap caches one summary per run object. A new analysis or continuation publishes a fresh run. A cleared workspace has no graph. The page also checks repository and tree identity, so a stale result cannot be opened against a different snapshot. Cache eviction of source text leaves graph evidence intact.

### Portable data

The [file specializations](../frontend/src/types/graph.ts) extend the existing GraphNode, GraphEdge and DependencyGraph interfaces. Only the file graph contains portable snapshot data, nodes, edges and coverage. Maps and query methods stay outside this JSON payload. Treat the published snapshot as immutable.

- Each measured file becomes a node even if parsing was unavailable or there are zero imports. A known internal target outside that set becomes a referenced-only node. Other unprocessed paths are omitted. Nodes expose path, basename, language hint, import scan status, retained symbol count when available and three degrees.
- Node IDs encode repository ID, tree SHA and relative path as an ordered JSON tuple. ZIP snapshots have their own repository identity. Edge IDs append the target path to the source tuple. Names, path separators, special characters and numeric versus string identities remain distinct. IDs omit job IDs and timings.
- An imports edge points from importer to target. Multiple occurrences share an edge with count, unique kinds, type-only count and sorted evidence IDs. Join these IDs to the same run's DependencyIndex.items to obtain source ranges. Evidence includes type-only imports and re-exports. A self-import is one directed edge.
- External candidates, unresolved, ambiguous, unsupported and non-literal occurrences contribute to coverage counts only. They never create internal nodes or edges.
- The [builder](../frontend/src/services/graph/build.ts) orders nodes by case-sensitive JavaScript string comparison of paths and edges by source then target path. It rejects mixed snapshot evidence and missing importers. Canonical ordering also resolves ranking and search ties.

### Runtime interface

Rehydrate a trusted JSON round trip with indexGraph. getNode, getNodeByPath, getEdge, hasNode and hasEdge use keyed lookups. getOutgoingEdges and getIncomingEdges return ordered adjacency lists. getDirectDependencies and getDirectDependents return neighbor IDs, including a direct self-edge when observed. Missing IDs return undefined for lookup or an empty adjacency list.

```ts
const summary = graphFor(run)
if (summary) {
  const { index } = summary
  const source = index.getNodeByPath(sourcePath)
  const target = index.getNodeByPath(targetPath)
  if (source && target) {
    const route = shortestPath(index, source.id, target.id, { maxDepth: 8, maxVisited: 500 })
    const callers = transitiveDependents(index, target.id, { maxDepth: 3 })
    const walk = traverse(index, source.id, { strategy: 'dfs', reverse: true })
  }
}
```

## Algorithms and limits

```mermaid
flowchart TD
  I[Ordered adjacency lists] --> S[Iterative finishing order]
  S --> R[Traverse transpose]
  R --> C[Strong components]
  C --> W[One directed witness per circular group]
  I --> U[Visit incoming and outgoing neighbors]
  U --> G[Weak groups and isolates]
  I --> Q[On-demand BFS or DFS]
  Q --> P[Shortest path via BFS parents]
```

[Traversal](../frontend/src/services/graph/queries.ts) is iterative. BFS uses a queue with a moving head. DFS maintains explicit edge cursors. Reverse search follows incoming links. Visited nodes include the start for budgeting, and ordinary traversal results exclude it. Depth zero means only the start can be visited. A DFS depth cap applies to the first discovery tree. Use BFS for distance-limited neighborhoods. Both transitive helpers use BFS.

Search defaults to the 8,000-node safety bound and supports smaller integer depth and visit limits. A boundary with no unseen neighbor is complete. Otherwise a truncated search reports depth or visited. Shortest path uses directed unweighted BFS and reconstructs ordered node and edge IDs by following predecessor links. The first discovered route wins ties. A valid identical endpoint gives zero hops. Missing nodes or invalid budgets produce invalid. Other statuses are found, no-path-observed and truncated. Partial coverage travels with every answer. No all-pairs paths or transitive closure are cached.

[Components](../frontend/src/services/graph/components.ts) use iterative Kosaraju passes for strong connectivity. A circular group has multiple mutually reachable files or one self-importing file. IDs encode sorted member IDs. Each group reports size and internal edge count. A restricted BFS finds one return path to the first member, preferring a multi-file witness when possible. One witness need not contain all members. Groups count strongly connected sets, not individual simple cycles. The weak partition follows edges in either direction and includes singletons.

### Metrics

For V file nodes and E unique internal directed edges, incoming and outgoing degrees count unique source and target files respectively. Total degree is their sum. A self-loop adds one to each. Both graph averages are E / V, or zero for an empty graph. Maxima default to zero. The top ten positive values in each ranking use descending degree then ascending path. Largest weak group ties use canonical order. An isolated analyzed file has both degrees zero. Isolation and cycles alone establish neither code quality nor runtime behavior.

Construction costs O(V + E + R) before sorting R retained occurrences, V nodes and E links. Canonical sorts cost at most O(V log V + E log E + R log R). Ranking uses O(V log V). Index creation, component analysis including all witnesses, and one unbounded search each take O(V + E) assuming bounded strings and average constant-time map access. Keyed lookups are expected O(1) and neighbor enumeration scales with degree. Space is O(V + E + R), including evidence references. Each SCC retains at most its size plus one IDs for the witness.

The existing ingestion ceiling is 2,000 measured files. Import budgets remain 200 per file, 6,000 per run and 4 MiB serialized dependency records. At most 6,000 distinct additional targets can be referenced. Graph metadata has a separate object and string cost. Lists show six entries per page for groups, members, path segments and isolates. Ranking panels render up to ten entries each.

## Coverage, privacy and extension points

The graph represents all retained internal links. Repository coverage is partial for scoped or loaded-only runs, unfinished jobs, incomplete trees, missing scans, unavailable grammars, recovery, retention limits or referenced-only targets. The denominator includes known regular files, even ineligible or oversized ones. The numerator includes partial scans. A successful job can therefore still show partial coverage. Module resolution is static. Unresolved aliases, computed paths and unsupported runtime conventions can hide connections even when every known file was scanned.

The engine makes no network requests, executes no imported code and stores no data outside the session. React escapes labels and isolates path text. IDs and paths may be sensitive. A future renderer can consume the portable graph and keep layout state separately. A future local consumer can request bounded neighborhoods and source evidence through these same interfaces. No visualization library, model, prompts, telemetry or external services are involved.

## Synthetic benchmarks

Run `node frontend/benchmarks/graph.mjs` from the repository root. Each row reports median milliseconds over 11 samples following three warmups per fixture. Fixture and dependency-index creation are excluded. Total includes build, adjacency indexing, circular groups with witnesses, weak groups and statistics. BFS and shortest path are separate on-demand measurements from the first node, with the last node as path destination. Individual medians need not add up to the total.

Chain edges advance one file. Branch uses a binary tree. Dense connects successive cyclic neighbors up to 12 per file and 6,000 links overall. Cycle closes the chain. Disconnected splits it into five-file chains. Synthetic input bypasses ingestion to exercise algorithms at 5,000 nodes. These measurements do not predict browser load time or increase repository limits. Bounded processing is synchronous on first overview access. The measurements supported keeping the existing analysis worker unchanged. Hardware, path sizes, engine warmup and garbage collection affect results.

Measured on Node.js v24.13.0 win32 10.0.26300 x64 Intel(R) Core(TM) i5-14400F

| Files | Shape | Edges | Build | Index | BFS | Path | SCC | Weak | Total |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | chain | 9 | 0.0368 | 0.0075 | 0.0111 | 0.0094 | 0.0220 | 0.0081 | 0.0906 |
| 10 | branch | 9 | 0.0173 | 0.0044 | 0.0036 | 0.0040 | 0.0123 | 0.0074 | 0.0547 |
| 10 | dense | 90 | 0.0978 | 0.0175 | 0.0044 | 0.0027 | 0.0183 | 0.0051 | 0.1378 |
| 10 | cycle | 10 | 0.0179 | 0.0051 | 0.0017 | 0.0026 | 0.0119 | 0.0026 | 0.0419 |
| 10 | disconnected | 8 | 0.0106 | 0.0037 | 0.0010 | 0.0010 | 0.0072 | 0.0017 | 0.0280 |
| 100 | chain | 99 | 0.0937 | 0.0236 | 0.0108 | 0.0200 | 0.0543 | 0.0159 | 0.2158 |
| 100 | branch | 99 | 0.0954 | 0.0238 | 0.0121 | 0.0138 | 0.0586 | 0.0189 | 0.2441 |
| 100 | dense | 1200 | 0.5301 | 0.1179 | 0.0375 | 0.0379 | 0.2014 | 0.0635 | 1.1223 |
| 100 | cycle | 100 | 0.0995 | 0.0344 | 0.0099 | 0.0192 | 0.0681 | 0.0204 | 0.2408 |
| 100 | disconnected | 80 | 0.0776 | 0.0225 | 0.0011 | 0.0007 | 0.0453 | 0.0164 | 0.1913 |
| 500 | chain | 499 | 0.4382 | 0.1184 | 0.0496 | 0.0733 | 0.2733 | 0.0945 | 1.0467 |
| 500 | branch | 499 | 0.4458 | 0.1220 | 0.0525 | 0.0568 | 0.2485 | 0.0851 | 1.0358 |
| 500 | dense | 6000 | 3.0202 | 0.7764 | 0.1587 | 0.1637 | 0.7730 | 0.2279 | 5.0933 |
| 500 | cycle | 500 | 0.4152 | 0.1095 | 0.0478 | 0.0721 | 0.2191 | 0.0787 | 0.9047 |
| 500 | disconnected | 400 | 0.3371 | 0.0909 | 0.0017 | 0.0009 | 0.1972 | 0.0628 | 0.8183 |
| 1000 | chain | 999 | 0.8138 | 0.2198 | 0.0944 | 0.1463 | 0.4718 | 0.1515 | 1.8152 |
| 1000 | branch | 999 | 0.8342 | 0.2283 | 0.1027 | 0.1151 | 0.4914 | 0.1732 | 1.8865 |
| 1000 | dense | 6000 | 3.0285 | 0.6838 | 0.2001 | 0.2154 | 1.0163 | 0.3100 | 5.4306 |
| 1000 | cycle | 1000 | 1.0205 | 0.3497 | 0.1164 | 0.1792 | 0.5381 | 0.2404 | 2.3497 |
| 1000 | disconnected | 800 | 0.7723 | 0.2083 | 0.0035 | 0.0010 | 0.4228 | 0.1435 | 1.8296 |
| 5000 | chain | 4999 | 4.5066 | 1.6824 | 0.6013 | 0.9509 | 2.8331 | 1.0230 | 10.7738 |
| 5000 | branch | 4999 | 4.4181 | 1.5493 | 0.5558 | 0.6823 | 2.9714 | 1.0353 | 11.4543 |
| 5000 | dense | 6000 | 4.7296 | 1.5993 | 0.5951 | 0.9028 | 2.8656 | 1.0722 | 11.1559 |
| 5000 | cycle | 5000 | 4.8651 | 1.6027 | 0.5696 | 0.9350 | 3.3721 | 0.9942 | 12.9165 |
| 5000 | disconnected | 4000 | 4.3477 | 1.3765 | 0.0098 | 0.0018 | 2.7197 | 0.9271 | 10.9137 |
