# Third-party notices

Direct packages checked against installed package metadata and license files for 0.1.0. Each license in the table refers to the redistribution instructions below. These terms cover upstream work only.

| Package and official source | Version | Use | License |
| --- | --- | --- | --- |
| [@zip.js/zip.js](https://github.com/gildas-lormeau/zip.js) | 2.39.0 | Local ZIP inspection and streaming | BSD-3-Clause |
| [web-tree-sitter](https://github.com/tree-sitter/tree-sitter/tree/v0.27.3/lib/binding_web) | 0.27.3 | Browser runtime and WASM | MIT |
| [tree-sitter-python](https://github.com/tree-sitter/tree-sitter-python) | 0.25.0 | Python grammar WASM | MIT |
| [tree-sitter-javascript](https://github.com/tree-sitter/tree-sitter-javascript) | 0.25.0 | JavaScript and JSX grammar WASM | MIT |
| [tree-sitter-typescript](https://github.com/tree-sitter/tree-sitter-typescript) | 0.23.2 | TypeScript and TSX grammar WASM | MIT |
| [react](https://github.com/react/react) | 19.3.1 | Components | MIT |
| [react-dom](https://github.com/react/react) | 19.3.1 | Browser rendering | MIT |
| [lucide-react](https://github.com/lucide-icons/lucide) | 1.96.0 | Icons | ISC and Feather MIT |
| [@codemirror/lang-cpp](https://www.npmjs.com/package/@codemirror/lang-cpp) | 6.0.3 | cpp highlighting | MIT |
| [@codemirror/lang-css](https://www.npmjs.com/package/@codemirror/lang-css) | 6.3.1 | css highlighting | MIT |
| [@codemirror/lang-html](https://www.npmjs.com/package/@codemirror/lang-html) | 6.4.12 | html highlighting | MIT |
| [@codemirror/lang-java](https://www.npmjs.com/package/@codemirror/lang-java) | 6.0.3 | java highlighting | MIT |
| [@codemirror/lang-javascript](https://www.npmjs.com/package/@codemirror/lang-javascript) | 6.2.5 | javascript highlighting | MIT |
| [@codemirror/lang-json](https://www.npmjs.com/package/@codemirror/lang-json) | 6.0.2 | json highlighting | MIT |
| [@codemirror/lang-markdown](https://www.npmjs.com/package/@codemirror/lang-markdown) | 6.5.3 | markdown highlighting | MIT |
| [@codemirror/lang-python](https://www.npmjs.com/package/@codemirror/lang-python) | 6.2.1 | python highlighting | MIT |
| [@codemirror/language](https://www.npmjs.com/package/@codemirror/language) | 6.13.1 | Highlighting, folding and brackets | MIT |
| [@codemirror/search](https://www.npmjs.com/package/@codemirror/search) | 6.7.3 | Literal in-file search | MIT |
| [@codemirror/state](https://www.npmjs.com/package/@codemirror/state) | 6.7.6 | Document state and extensions | MIT |
| [@codemirror/view](https://www.npmjs.com/package/@codemirror/view) | 6.44.5 | Read-only editor and gutters | MIT |
| [@lezer/highlight](https://www.npmjs.com/package/@lezer/highlight) | 1.2.5 | Token styling classes | MIT |
| [vite](https://github.com/vitejs/vite) | 8.4.6 | Dev server and bundler | MIT |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | 6.4.0 | JSX and refresh | MIT |
| [typescript](https://github.com/microsoft/TypeScript) | 6.0.3 | Static typing | Apache-2.0 |
| [@types/react](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react) | 19.3.4 | Component types | MIT |
| [@types/react-dom](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/react-dom) | 19.3.0 | Renderer types | MIT |
| [tailwindcss](https://github.com/tailwindlabs/tailwindcss) | 4.3.5 | CSS utilities | MIT |
| [@tailwindcss/vite](https://github.com/tailwindlabs/tailwindcss) | 4.3.5 | CSS build integration | MIT |
| [eslint](https://github.com/eslint/eslint) | 10.17.0 | Lint engine | MIT |
| [@eslint/js](https://github.com/eslint/eslint) | 10.0.1 | Recommended rules | MIT |
| [typescript-eslint](https://github.com/typescript-eslint/typescript-eslint) | 8.77.0 | TypeScript parsing and rules | MIT |
| [fastapi](https://github.com/fastapi/fastapi) | 0.168.5 | API and OpenAPI | MIT |
| [uvicorn](https://github.com/Kludex/uvicorn) | 0.58.0 | ASGI server | BSD-3-Clause |
| [pydantic](https://github.com/pydantic/pydantic) | 2.14.4 | Response validation | MIT |
| [pydantic-settings](https://github.com/pydantic/pydantic-settings) | 2.16.4 | Environment loading | MIT |
| [pytest](https://github.com/pytest-dev/pytest) | 9.2.0 | Test runner | MIT |
| [httpx](https://github.com/encode/httpx) | 0.29.0 | In-process API requests | BSD-3-Clause |

The three grammar packages supply four individually distributed binaries. Their package licenses were checked separately from the runtime. See [artifact revisions and checksums](docs/tree-sitter.md) and the full upstream MIT texts in [browser notices](frontend/public/THIRD-PARTY.txt).

## Redistribution

These permissive direct licenses allow redistribution subject to their conditions. Preserve the actual shipped texts, including disclaimers. This inventory alone cannot replace them.

- [MIT](https://opensource.org/license/mit) and ISC require retaining copyright and permission notices. Keep Lucide's complete license including the Feather section. [Browser notices](frontend/public/THIRD-PARTY.txt) include the installed React, React DOM, scheduler, Lucide and Tailwind texts. Vite copies them into dist. Refresh from each package's LICENSE on upgrades.
- BSD-3-Clause requires copyright, conditions and disclaimer in source and accompanying binary materials. Do not imply endorsement.
- [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) requires the license, applicable attribution and NOTICE material, retained relevant notices and prominent change notices in modified files.

## Explorer runtime dependencies

All 13 direct editor packages and 17 additional runtime packages were checked against the installed MIT license texts. [Browser notices](frontend/public/THIRD-PARTY.txt) include each package, pinned version and license. Transitive packages include CodeMirror language helpers, Lezer grammars and runtime, cluster breaking, crelt, style-mod and w3c-keyname. The language packages bring in autocomplete and lint modules. The read-only editor enables neither completion nor a lint service.

## Transitive review before releases

Run `npm.cmd --prefix frontend ls --all` and inspect frontend/package-lock.json, platform packages and installed LICENSE and NOTICE files, including embedded Vite credits. Run `.\backend\.venv\Scripts\python.exe -m pip inspect` and compare with backend/requirements.lock. Check wheel .dist-info licenses when metadata is incomplete. Inspect actual artifacts for vendored code and bundled assets.

Lightning CSS (build tooling) and certifi (Python certificate data) declare [MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/). If shipping covered files, preserve notices and review corresponding source availability and modification obligations. No dependency trees are vendored here. Recheck all target platforms, Swagger assets if bundled and overall compatibility once maintainers select a project license.
