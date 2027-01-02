import type { FileDependencies, Occurrence, ResolutionStatus } from './dependencies'
import type { JobIdentity, SourceRun } from './analysis'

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

export interface FileNode extends GraphNode {
  type: 'file'
  filePath: string
  analysis: FileDependencies['status'] | 'referenced-only'
  symbols: number | null
  incoming: number
  outgoing: number
  degree: number
}

export interface ImportEdge extends GraphEdge {
  relationship: 'imports'
  occurrences: number
  evidence: string[]
  kinds: Occurrence['kind'][]
  typeOnlyCount: number
}

export interface FileGraph extends DependencyGraph {
  snapshot: Omit<JobIdentity, 'jobId'>
  nodes: FileNode[]
  edges: ImportEdge[]
  coverage: {
    partial: boolean
    treePartial: boolean
    scope: string | null
    status: SourceRun['status']
    known: number
    scanned: number
    incomplete: number
    unavailable: number
    unsupportedFiles: number
    counts: Record<ResolutionStatus, number>
  }
}
