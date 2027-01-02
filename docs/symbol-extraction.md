# Named symbol extraction

**Phase 4 IN PROGRESS.** Load a public repository and open eligible files. Choose **Analyze Loaded Files**, then **Explore Symbols** under **Code Structure**. The list covers the current run only. Opening a file later requires a rerun to include it.

```mermaid
flowchart LR
  C[Cached source file] --> P
  subgraph Browser worker
    P[Tree-sitter parse] --> M[Syntax metrics and preview]
    M -->|Same live tree| S[Symbol extraction]
    S --> D[Release cursor and tree]
    D --> R[Worker response]
  end
  R --> V[Validate ticket and bounded payload]
  V --> I[Workspace symbol index]
  I --> O[File outline]
  I --> F[Search analyzed symbols]
  O --> E[Read-only CodeMirror]
  F --> E
```

## Extraction and scope

The [parser manager](../frontend/src/services/analysis/parsing/parserManager.ts) normalizes newlines and parses once. A second iterative cursor walks the original tree after syntax inspection. The UI preview omits nodes and is never used as the extraction input. The cursor is released in a finally block before the tree is deleted. A failed extraction leaves the earlier measurements and syntax result usable.

The [definition rules](../frontend/src/services/analysis/symbols/definitions.ts) use syntax kinds, fields and tokens from the pinned grammars. See the [Tree-sitter node metadata format](https://tree-sitter.github.io/tree-sitter/using-parsers/6-static-node-types.html) and the [Python](https://github.com/tree-sitter/tree-sitter-python/blob/293fdc02038ee2bf0e2e206711b69c90ac0d413f/src/node-types.json), [JavaScript](https://github.com/tree-sitter/tree-sitter-javascript/blob/44c892e0be055ac465d5eeddae6d3e194424e7de/src/node-types.json), [TypeScript](https://github.com/tree-sitter/tree-sitter-typescript/blob/f975a621f4e7f532fe322e13c4f79495e0a7b2e7/typescript/src/node-types.json) and [TSX](https://github.com/tree-sitter/tree-sitter-typescript/blob/f975a621f4e7f532fe322e13c4f79495e0a7b2e7/tsx/src/node-types.json) schemas.

| Grammar | Recognized forms |
| --- | --- |
| Python and stubs | Classes, nested classes, functions, async definitions, direct class members, __init__ constructors and simple lambda assignments. Direct staticmethod and classmethod decorators are syntactic markers. Decorator calls and qualified decorators use a generic complex marker. |
| JavaScript and JSX | Function and generator declarations, named expressions, simple variable or assignment bindings for functions, arrows and classes, methods, constructors, accessors, static members, export wrappers and directly owned object methods. An object with methods contributes an object container. |
| TypeScript and TSX | Applicable JavaScript forms plus generic declarations, abstract classes, interfaces, method and overload signatures, type aliases, enums and simple namespaces. Each signature has its own location and contributes to Other rather than implementation counts. |

A per-file stack pops scopes when traversal leaves their subtree. Parent IDs link definitions to their nearest recorded owner. For example, a nested function in a Python method has a name like Service.create.validate. Export and decorator wrappers add metadata without additional symbols. A direct binding takes precedence over the internal name of the same expression. Unbound anonymous expressions are omitted. Computed names and member assignments without a simple binding may be skipped with a partial warning. Scope names describe lexical containment only.

Direct JSX expression bodies and direct JSX returns among the first 64 body children can mark candidates. This does not establish framework usage. Conditional returns, indirect wrappers, dynamically created names, decorators and runtime aliases can obscure definitions. The extractor does not evaluate code or resolve calls.

## Data and identity

[CodeSymbol](../frontend/src/types/symbols.ts) carries the repository, tree, blob, path, grammar, name, qualified name, kind, containing ID, depth, declaration and identifier ranges, parameter metadata, modifiers and error flags. IDs serialize an ordered JSON array of repository ID, tree SHA, blob SHA, relative path, kind, qualified name and normalized declaration start. Job IDs and timestamps are excluded. Unchanged snapshots reproduce the same IDs. Edits and snapshot changes may change them.

Ranges are zero-based, end-exclusive UTF-16 offsets and coordinates in LF-normalized text. Declaration ranges use the definition node, Python decorator wrapper or binding declarator. The interface displays one-based lines. Selecting a result verifies the live job, snapshot, path and blob, selects a cache-only tab and checks the exact name and coordinates in CodeMirror before temporary highlighting. **Reload Source** explicitly retrieves an expired file. Existing tab and cache limits still apply.

The parameter count includes explicit receiver parameters. Separators and comments are excluded. Names, optional and variadic markers, complexity and default presence are retained. A complex pattern can have a null name. Type expressions, default values, bodies and decorator arguments are omitted. Declaration-only flags include signatures, interfaces, aliases, ambient wrappers and Python stubs. Membership of an exported container does not imply an explicit export modifier.

## Limits and partial results

| Limit | Default |
| --- | ---: |
| Cursor visits per extraction | 100,000 |
| File / job symbols | 500 / 5,000 |
| Named scope levels | 32 |
| Parameter details / decorator markers | 50 / 12 |
| Name / qualified name in UTF-16 units | 256 / 1,024 |
| Encoded item budget per file / job | 768 KiB / 6 MiB |
| Workspace search results per page | 60 |

The byte budget counts UTF-8 JSON bytes per item plus a separator. Bounded headers, warning codes, syntax data and JS object overhead are separate. Both worker and controller enforce job budgets. Counts describe retained symbols. A partial result identifies syntax recovery, skipped names, duplicates or exhausted limits. Parser failure yields skipped extraction. Unsupported files keep statistics. Extraction failure reports a fixed status without a raw exception. Cache misses remain queue skips. Cancellation and the 30-second watchdog release the worker.

## Search and navigation

The current in-memory index references the validated per-file symbols. **Outline** filters one file and supports expand, collapse and keyboard selection. **Symbols** matches case-insensitive literal text against qualified names, kinds and paths. Methods include getters and setters. Other includes signatures, namespaces, enums and object containers. Use Tab to reach controls, arrows or Home and End to navigate results, and Enter to reveal a definition. On narrow screens use Back to files to return to the panels.

Clearing results, replacing a snapshot or reloading discards the index. No extracted names are written to persistent storage. Future graph work can reference these snapshot-specific IDs and source spans. [Import extraction and cross-file resolution](dependency-analysis.md) share the parsing lifecycle. Impact analysis remains future work.
