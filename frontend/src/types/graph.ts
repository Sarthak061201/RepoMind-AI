/** Portable annotations for both JSON and worker messages. */
type Metadata = Record<string, string | number | boolean | null>

/** A file, symbol or external dependency in one snapshot. */
export interface GraphNode {
  id: string
  label: string
  type: 'file' | 'module' | 'function' | 'class' | 'external'
  filePath: string | null
  language: string | null
  metadata?: Metadata
}

/** Directed relationship from the referencing node to its target. */
export interface GraphEdge {
  id: string
  source: string
  target: string
  relationship: 'imports' | 'calls' | 'extends' | 'contains' | 'depends-on'
  metadata?: Metadata
}

/** Renderer-independent graph, possibly incomplete. */
export interface DependencyGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}
