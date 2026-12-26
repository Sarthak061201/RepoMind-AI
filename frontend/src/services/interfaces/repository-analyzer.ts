import type { AnalysisProgress, AnalysisResult } from '../../types/analysis'
import type { ExecutionMode, RepositorySource } from '../../types/repository'

/** Per-request ceilings can only lower provider limits. */
export interface AnalysisOptions {
  maxRepositoryFiles?: number
  maxFileSizeKB?: number
  maxRepositorySizeMB?: number
}

/** Local inputs use opaque references issued by a future local service. */
export type AnalysisRequest = (
  | { source: 'github'; url: string; ref?: string }
  | { source: 'zip' | 'local'; inputId: string }
) & { options?: AnalysisOptions }

/** Features available without probing another execution mode. */
export interface AnalyzerCapabilities {
  mode: ExecutionMode
  sources: readonly RepositorySource[]
  languages: readonly string[]
  supportsPrivateRepositories: boolean
}

/** Rejection details suitable for presentation after sanitization. */
export interface AnalysisError extends Error {
  code: 'invalid-input' | 'unsupported' | 'rate-limited' | 'limit-exceeded'
    | 'unavailable' | 'analysis-failed' | 'cancelled'
  retryable: boolean
}

/** Implementations reject with AnalysisError when no result can be delivered. */
export interface IRepositoryAnalyzer {
  readonly capabilities: AnalyzerCapabilities
  analyze(
    request: AnalysisRequest,
    controls?: {
      signal?: AbortSignal
      onProgress?: (progress: AnalysisProgress) => void
    },
  ): Promise<AnalysisResult>
}
