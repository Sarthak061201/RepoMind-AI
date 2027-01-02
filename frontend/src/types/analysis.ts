import type { FileSymbolResult, WorkspaceSymbolIndex } from './symbols'
import type { FileParsingResult, ParsingSummary } from './parsing'
import type { DependencyIndex, FileDependencies } from './dependencies'
import type { DependencyGraph } from './graph'
import type { RepositoryFile, RepositoryMetadata } from './repository'

export type AnalysisStatus =
  | 'idle'
  | 'validating'
  | 'fetching'
  | 'statistics'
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

export interface JobIdentity {
  jobId: number
  repositoryId: number | string
  treeSha: string | null
}

export interface Measurements {
  sizeBytes: number
  totalLines: number
  nonEmptyLines: number
  blankLines: number
  characters: number
  longestLine: number
  averageLine: number
}

export interface FileIssue {
  path: string
  ingestion: 'failed' | 'skipped' | 'retrieved'
  statistics: 'skipped' | 'failed'
}

export interface FileStatistics extends Measurements {
  ingestion: 'retrieved'
  statistics: 'completed'
  blobSha: string | null
  parsing: FileParsingResult
  symbols: FileSymbolResult
  dependencies: FileDependencies
  path: string
  extension: string | null
  inferredLanguage: string | null
}

export interface SourceRun extends JobIdentity {
  status: 'statistics' | 'completed' | 'failed' | 'cancelled'
  startedAt: number
  completedAt?: number
  durationMs: number
  currentPath?: string
  syntax: ParsingSummary
  index: WorkspaceSymbolIndex
  dependencies: DependencyIndex
  knownTreeFiles: number
  treePartial: boolean
  eligibleTreeFiles: number
  scope?: string
  phase: 'retrieving' | 'processing'
  issues: FileIssue[]
  retrievedFiles: number
  reservedBytes: number
  requests: number
  queuedFiles: number
  processedFiles: number
  skippedFiles: number
  failedFiles: number
  progress: number
  coverage: number
  partial: boolean
  files: FileStatistics[]
  totalProcessedBytes: number
  totalLines: number
  nonEmptyLines: number
  blankLines: number
  languageDistribution: Record<string, number>
  extensionDistribution: Record<string, number>
  largestProcessedFile?: FileStatistics
  longestProcessedFileByLines?: FileStatistics
  warnings: AnalysisWarning[]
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
