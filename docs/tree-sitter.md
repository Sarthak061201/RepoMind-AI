# Tree-sitter in the browser

**Phase 4 IN PROGRESS.** The initial syntax integration was verified in a local production preview. Open eligible files and choose **Analyze Loaded Files**. Use **Inspect** on the dashboard or open **Syntax Structure** under the read-only editor. Expand a named node or select its label to center the editor and highlight its range for 2.4 seconds.

```mermaid
flowchart LR
  UI[Dashboard and Explorer] --> W[Workspace and cache]
  W --> Q[Bounded queue]
  Q -->|One file and snapshot ticket| A
  subgraph Dedicated browser worker
    A[Source measurements] --> R[Extension registry]
    R -->|Unsupported| S[Statistics only]
    R -->|Supported| P[Parser manager]
    P --> T[Tree and cursor]
    T --> B[Bounded summary]
  end
  V[Same-origin Vite assets] -->|Runtime and selected grammar| P
  B --> C[Validated in-memory result]
  S --> C
  C --> UI
```

## Pinned inputs

The official [web binding](https://github.com/tree-sitter/tree-sitter/tree/v0.27.3/lib/binding_web) ships as web-tree-sitter 0.27.3. Its supported ABI range is 13–15. Each upstream npm archive contains its own MIT license. The [browser notices](../frontend/public/THIRD-PARTY.txt) reproduce those texts. No native grammar dependency is installed. The [registry](../frontend/src/services/analysis/parsing/languageRegistry.ts) uses the existing case-insensitive file extension utility.

| Language | Extensions | Official package and revision | ABI |
| --- | --- | --- | --- |
| Python | py, pyi | [tree-sitter-python 0.25.0](https://github.com/tree-sitter/tree-sitter-python/tree/293fdc02038ee2bf0e2e206711b69c90ac0d413f) | 15 |
| JavaScript | js, jsx, mjs, cjs | [tree-sitter-javascript 0.25.0](https://github.com/tree-sitter/tree-sitter-javascript/tree/44c892e0be055ac465d5eeddae6d3e194424e7de) | 15 |
| TypeScript | ts, mts, cts | [tree-sitter-typescript 0.23.2](https://github.com/tree-sitter/tree-sitter-typescript/tree/f975a621f4e7f532fe322e13c4f79495e0a7b2e7) | 14 |
| TSX | tsx | Same TypeScript package, separate TSX binary | 14 |

### Artifact SHA-256

These digests cover the original package files and the corresponding production WASM outputs. The runtime package is pinned by npm lockfile integrity at [revision a1e0746](https://github.com/tree-sitter/tree-sitter/tree/a1e07467b9bcfffe154936c496450ef0f7c0e80a).

```text
B64CF74C14A04C90FD4FC8A343632FD25A29EF9D91AE0ADA0FE3EAF80CDCD658  web-tree-sitter.wasm
16108B50DF4EE9A30168794252AB55E7C93BFC5765D7FA0AA3E335752C515F47  tree-sitter-python.wasm
5FB488D0CABB4775A594BAB85682DE5AD6CE83C0D6AC997A9F82DD084D571240  tree-sitter-javascript.wasm
778025DB5A8BE0E70F8CCC3671E486DFEDDD048C25D9E8A70C26DE2E1BF6F97D  tree-sitter-typescript.wasm
79E5DA75EA62855A0CD67177685F0164EAC87D5F630B3CBE1E0A099751AD30F8  tree-sitter-tsx.wasm
```

### Reproduce or upgrade

1. Review each exact version with `npm view <package>@<version> repository maintainers license gitHead dist.integrity`. Check upstream activity and npm advisories. Review changes to the binding API, ABI range and licenses.
2. In a temporary folder run `npm pack --ignore-scripts tree-sitter-python@0.25.0 tree-sitter-javascript@0.25.0 tree-sitter-typescript@0.23.2`. Check archive SHA-512 against npm integrity. Extract each archive into its own directory with `tar -xf <archive> -C <directory>`.
3. Copy only the four listed grammar files from the package roots into frontend/src/assets/tree-sitter. Verify with `Get-FileHash -Algorithm SHA256`. Install the runtime with `npm ci` in frontend. For upgrades install the reviewed exact runtime version and update the lockfile, registry, notices, digests, links and real parser tests together.
4. Run the frontend checks and production preview. Verify each grammar loads and parses a representative sample. Check MIME types, same-origin requests, CSP and cancellation. A digest mismatch requires investigation before shipping.

## Job and resource lifetime

[Parser manager](../frontend/src/services/analysis/parsing/parserManager.ts) dynamically imports the official module inside the existing worker when a supported file arrives. One initialization promise and one load promise per requested language deduplicate work. Explicit static asset URLs let Vite fingerprint each grammar. Only the registry chooses an asset. A single parser changes languages between sequential files. Failed loads stay failed for that job to avoid retry loops. Run Again starts a fresh worker.

The [queue and cache limits](analysis-pipeline.md) remain in force. Each file has a 30-second watchdog covering initialization, parsing and traversal. Cancellation or a stalled worker terminates the entire worker realm including WASM memory, preserving prior results. The controller records the affected path on failure. Normal traversal deletes the cursor and tree in finally blocks. The last scheduled file deletes the parser. Termination also releases resources if queued tail entries expire before dispatch. The [symbol extractor](symbol-extraction.md) reads the same tree after syntax inspection. Results retain bounded identifiers and ranges without the syntax tree or function bodies.

The iterative cursor visits up to 100,000 nodes per file including anonymous tokens. Root depth is zero. Visited, named, ERROR, missing and maximum depth counts describe only the visited portion when incomplete. The root error flag determines recovery status even when traversal stops early. At most 20 diagnostics and 150 named nodes in the first eight levels are retained per file. With 30 cached files this bounds a job at 600 diagnostics and 4,500 preview nodes. Truncating a preview alone does not truncate metrics. Adjust limits in [parsing.ts](../frontend/src/types/parsing.ts).

## Positions, errors and coverage

The worker measures original UTF-8 size and text first. Parsing uses LF-normalized input so CRLF and bare CR match CodeMirror. For string input the pinned binding reports UTF-16 code units for offsets and columns. Real parser tests check astral and multibyte characters against CodeMirror. Ranges are zero-based and end-exclusive. The interface displays one-based coordinates and omits a trailing empty line from inclusive node labels. Navigation checks repository, tree, path, blob and editor coordinates. An expired source requires explicit reload.

Recoverable errors and missing elements are generic syntax observations. A successful parse cannot establish correctness or security. Runtime, grammar and parse failures preserve source statistics. Unsupported files also retain measurements. No automatic GitHub fetch occurs during parsing.

- Job progress counts terminal queue entries. Source coverage counts measured paths among all known eligible files.
- Loaded syntax success counts parsed paths among supported files queued at the start, even if some later expire.
- Known syntax coverage counts parsed paths among eligible supported files in the available tree. Both ratios include recovered parses.
- Grammar support counts supported eligible paths among all eligible paths. Empty denominators display as unavailable. Partial trees cannot establish repository-wide totals.

## Browser checks and limits

Use a modern browser with module workers, WebAssembly, dynamic imports and same-origin asset access. The local Vite production preview was tested in Chrome 159 on Windows, including mobile viewport emulation. Cross-browser and deployed checks remain open. The worker ran with a test CSP restricting scripts to self and wasm-unsafe-eval. Vite flags two direct eval sites in the upstream Emscripten glue for embedded JavaScript in side modules. The approved grammar binaries worked with JavaScript string evaluation blocked. Do not enable unsafe-eval or accept user modules.

Syntax structure is independent of CodeMirror highlighting. Future work includes import resolution and graph construction. No semantic analysis is performed here.

## Loader warning investigation

Vite reports direct eval at lines 2365 and 2388 in the installed web-tree-sitter 0.27.3 JavaScript. These are the generated Emscripten dynamic loader helpers addEmAsm and addEmJs. They construct functions from embedded JavaScript sections of side modules. The inputs to these helpers come from module exports, separate from the text passed to Parser.parse.

Inspection of WebAssembly.Module.exports on all four pinned binaries found neither __start_em_asm nor any __em_js__ exports. Chrome 159 in the local production preview parsed and extracted all four grammars under a test worker response policy with script-src 'self' 'wasm-unsafe-eval'. This blocks JavaScript string evaluation. A control with script-src 'self' alone blocked WebAssembly compilation. The application preserved source measurements and reported parser failure and skipped extraction. No production CSP change was made.

The [official release](https://github.com/tree-sitter/tree-sitter/releases/tag/v0.27.3) matched the latest upstream release reviewed. The [binding API](https://github.com/tree-sitter/tree-sitter/blob/v0.27.3/lib/binding_web/README.md) documents initialization options such as locateFile. No supported option was found that removes the generated loader branches. [Emscripten DYNAMIC_EXECUTION](https://emscripten.org/docs/tools_reference/settings_reference.html#dynamic-execution) is a compile-time setting with dynamic linking limitations. No verified compatible upstream replacement was identified. Keep warnings visible, preserve package integrity and repeat the export and CSP checks on upgrades.
