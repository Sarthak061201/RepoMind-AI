# Architecture

Phase 1 provides one React landing page, public configuration and shared TypeScript contracts. FastAPI independently serves project and health JSON. The diagram shows the proposed processing paths. Neither analyzer nor the AI layer exists today.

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

- **Browser first.** Validate an authorized public GitHub URL, resolve the revision and retrieve permitted contents within API and memory budgets. Filter files before parsing. Use Web Workers for Tree-sitter WASM and graph processing, with Graphology as a candidate. Report progress, handle cancellation and surface incomplete coverage. Prefer memory with optional IndexedDB caching. See [deployment constraints](deployment.md).
- **Full local.** FastAPI will manage authorized private inputs, ZIP files and larger jobs within device limits. Python Tree-sitter and NetworkX will operate on private snapshots with SQLite metadata. Plan complete deletion of snapshots and derived data.
- **Presentation.** Map results to React Flow views, file exploration, read-only source, statistics and impact previews. Preserve usable results on partial failure. No renderer-specific state belongs in the contracts.

## Dataset and evidence

Each authorized repository supplies the dynamic dataset. Scope files, symbols and import relationships to one immutable revision or archive digest. Keep existing authorized alert provenance and timestamps separate. Static analysis produces the graph. A dependency from A to B means changes to B may affect A. Walk reverse dependency edges with cycle detection for potential impact. Containment alone does not prove a dependency.

Dynamic imports, reflection, unsupported frameworks and unresolved symbols can leave gaps. Preserve warnings and source spans. Static reachability cannot establish runtime effects.

## Optional explanations

Developer 2 will interpret available evidence using optional local or browser inference. Generated claims cannot silently create graph edges. Verify references and ownership, respect access boundaries and retain human review. See the [handover](ai-handover.md) and [responsible AI plan](responsible-ai.md).
