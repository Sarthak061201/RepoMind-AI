# Dependency analysis

Run **Analyze Repository**, **Analyze Selected Folder** or **Analyze Loaded Files**. In **Dependencies**, filter by status or search for a path, module or imported name. Select a source line to highlight the statement or call. Select the target to inspect the referenced file. In File Explorer, **Imported by** links back to individual import sites.

## Architecture

```mermaid
flowchart TD
  T[Available snapshot tree] --> P[Case-sensitive file path set]
  T --> Q[Scoped ingestion queue]
  Q --> W[Analysis worker]
  W --> A[Live Tree-sitter tree]
  A --> S[Syntax and symbols]
  A --> I[Bounded import walk]
  S --> V[Validated file reply]
  I --> V
  V --> C[Current job and snapshot checks]
  P --> R[Per-file resolution]
  C --> R
  R --> F[Retained file results]
  F --> D[Forward and reverse indexes]
  D --> UI[Dashboard and File Explorer]
```

The worker parses each supported input once. A separate cursor extracts imports from the live tree after symbol processing. The cursor is released even on failure and the parser manager deletes the tree. Import failure leaves other measurements intact. The controller validates message identity, lengths, types and source ranges, then resolves a bounded batch on the main thread against a path set built once per job. No provider reads occur in either stage.

Cancellation keeps accepted file results. Continuation counts their existing records and bytes against the same limits and resumes pending work. Reports derive indexes from retained files, independent of the 30-file editor cache. Changing snapshots or clearing results drops the index. Stale replies cannot populate a new run.

## What an occurrence means

`frontend/src/types/dependencies.ts` defines a record with repository, tree and blob identity, source path, language, kind, original module string without delimiters, names and aliases, type-only flag, range, target, status and reason. The stable ID serializes snapshot and file identity, starting offset and ordinal. Two modules in one Python statement can share a span. Coordinates use zero-based lines and UTF-16 columns and offsets in LF-normalized text, with an exclusive end. The UI displays one-based lines.

- JavaScript, TypeScript and TSX support default, named, namespace, side-effect and type imports, re-exports including stars, TypeScript import assignments, direct `require()` and dynamic `import()`. Literal strings and templates without substitutions supply paths. Computed calls store a null specifier. Mixed clauses can contain individual type names.
- Python supports dotted and aliased imports, multiple modules, relative and absolute `from` statements, wildcard and future imports. A named source module produces one occurrence even when many names are imported. With only leading dots, each named sibling is a separate lookup.
- The walk recognizes grammar nodes, including multiline forms. Import-like text in strings and comments creates no links. Shadowed require functions, runtime reachability and binding origins are outside this analysis.

## Resolution

The resolver indexes **all available file paths**, including assets and files outside the run. Comparisons are case-sensitive. It rejects root escapes, absolute paths, URLs, backslashes, escaped or special specifiers and unsupported alias forms. No escape decoding, filesystem access or runtime evaluation occurs.

1. For JS-family relative paths, collapse dot segments against the source directory. Try an exact file, then for extensionless references also consider files and directory indexes with js, jsx, mjs, cjs, ts, tsx, mts, cts or json extensions. Explicit assets such as CSS can match directly. Directory references use indexes.
2. For Python, start absolute modules at the repository root. One leading dot means the current package and each extra dot ascends one directory. Check module files and package `__init__` entries with .py or .pyi extensions. For `from pkg import name`, resolve pkg. For `from . import name`, check the sibling module or package. A wildcard with only dots checks the package entry.
3. A single available match is **internal**. Multiple matches are **ambiguous**, with no preferred extension. Missing relative targets are **unresolved**. Bare package-like JS specifiers and missing absolute Python roots in a complete tree are **external candidates**. These may be aliases or standard library references. Special formats are **unsupported** and computed paths are **non-literal**.

External counts measure occurrences. No packages are verified. Bundler aliases, package exports, extension remapping, custom Python search paths and runtime namespace or attribute behavior can change the actual target. Partial trees may hide additional matches.

## Coverage and storage

A resolved target can have no scanned source. Coverage counts supported files scanned against known supported files in the snapshot. Recovered syntax and retention limits mark extraction partial. Failed or skipped scans are unavailable. Unsupported formats may still have incoming links. Folder scopes, cancellation and incomplete trees can leave reverse results incomplete. An empty list means no matching references were observed.

| Limit | Purpose |
| --- | --- |
| 100,000 cursor visits and 200 occurrences per file | Bound traversal and individual worker replies separately from symbols |
| 24 names per occurrence, 128 UTF-16 units each | Bound large binding lists |
| 512 UTF-16 units per specifier | Skip oversized paths without resolving a truncated string |
| 6,000 records and 4 MiB of serialized UTF-8 record data per run | Limit both index size and unusually verbose records. This budget excludes JS object and map overhead |
| 30 rows per page | Bound rendered elements in both views |

The path set takes one pass over the tree. Resolution checks a bounded candidate list per occurrence. Each report builds adjacency sets and occurrence maps in one pass over retained files and records. Forward and reverse sets deduplicate ordered file pairs. Outgoing and incoming lists retain individual evidence. Cycles need no recursion. The [graph engine](graph-engine.md) emits one imports edge per directed file pair with occurrence IDs as evidence. Change impact analysis remains planned.

Extraction timing sums worker walks. Resolution timing sums controller collection including identity and byte accounting. These exclude initial path indexing, report construction, rendering and network latency.

## Privacy

Only bounded metadata is added to in-memory results. Module strings and names may themselves be sensitive. No dependency telemetry, source uploads, remote module loads, package installation or execution occur. ZIP reads stay local. GitHub navigation can prompt for **Reload Source** when the editor lacks a cached copy. Explicit retrieval follows existing provider limits and eligibility rules.
