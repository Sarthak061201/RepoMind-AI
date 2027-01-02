import type { SourceRange, SupportedLanguage } from './parsing'
import type { SymbolFile } from './symbols'

export const importLimits = {
  file: 200, job: 6000, bytes: 4 * 1024 ** 2, names: 24, name: 128, specifier: 512,
}
export const importKinds = ['import', 'side-effect', 're-export', 'require', 'dynamic', 'python', 'from'] as const
export const statuses = ['internal', 'external', 'unresolved', 'ambiguous', 'unsupported', 'non-literal'] as const
export type ResolutionStatus = typeof statuses[number]

export interface Occurrence {
  kind: typeof importKinds[number]
  specifier: string | null
  names: string[]
  typeOnly: boolean
  range: SourceRange
}

export interface Extraction {
  status: 'complete' | 'partial' | 'failed' | 'unsupported' | 'skipped'
  items: Occurrence[]
  durationMs: number
}

export interface Resolution {
  status: ResolutionStatus
  target: string | null
  reason: string
}

export interface Dependency extends Occurrence, Resolution, SymbolFile {
  id: string
  language: SupportedLanguage
}

export interface FileDependencies extends Omit<Extraction, 'items'> {
  items: Dependency[]
  resolutionMs: number
  bytes: number
}

export interface DependencyIndex {
  items: Dependency[]
  forward: Map<string, Set<string>>
  reverse: Map<string, Set<string>>
  outgoing: Map<string, Dependency[]>
  incoming: Map<string, Dependency[]>
  counts: Record<ResolutionStatus, number>
  relationships: number
  scanned: number
  partial: number
  failed: number
  extractionMs: number
  resolutionMs: number
}
