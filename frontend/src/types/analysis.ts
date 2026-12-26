import type { DependencyGraph } from './graph'
import type { RepositoryFile, RepositoryMetadata } from './repository'

export type AnalysisStatus =
  | 'idle'
  | 'validating'
  | 'fetching'
  | 'parsing'
  | 'analyzing'
  | 'completed'
  | 'failed'
  | 'cancelled'

/** A progress snapshot. Unknown totals allow indeterminate progress. */
export interface AnalysisProgress {
  status: AnalysisStatus
  currentStep: string
  processedFiles: number
  totalFiles: number | null
  percentage: number | null
  message?: string
}

/** Observed counts for the discovered part of the repository. */
export interface RepositoryStatistics {
  totalFiles: number
  totalDirectories: number
  totalLines: number | null
  languageDistribution: Record<string, number>
  dependencyCount: number
  skippedFiles: number
}

/** Nonfatal issue, optionally scoped to one file. */
export interface AnalysisWarning {
  code: string
  message: string
  filePath?: string
  severity: 'info' | 'warning' | 'error'
}

/** A usable snapshot, including explicitly marked partial results. */
export interface AnalysisResult {
  repository: RepositoryMetadata
  files: RepositoryFile[]
  graph: DependencyGraph
  statistics: RepositoryStatistics
  warnings: AnalysisWarning[]
  analyzedAt: string
  partial: boolean
}
