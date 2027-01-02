import type { AnalysisProgress, AnalysisStatus } from '../../types/analysis'

const labels: Record<AnalysisStatus, string> = {
  idle: 'Idle',
  validating: 'Validating repository',
  fetching: 'Retrieving repository files',
  statistics: 'Calculating statistics and parsing supported files',
  parsing: 'Parsing source code',
  analyzing: 'Building dependency relationships',
  completed: 'Analysis complete',
  failed: 'Analysis failed',
  cancelled: 'Analysis cancelled',
}

/** Keep unknown measurements indeterminate, including when no total is available. */
export function progressView(progress: AnalysisProgress) {
  const { status, currentStep, percentage, processedFiles, totalFiles, message } = progress
  if (status === 'idle') return null
  const active = status !== 'completed' && status !== 'failed' && status !== 'cancelled'
  const measured = percentage !== null && Number.isFinite(percentage) && percentage >= 0 && percentage <= 100
  return {
    active,
    title: active && currentStep.trim() ? currentStep.trim() : labels[status],
    message: message?.trim() || undefined,
    percentage: measured ? percentage : undefined,
    files: totalFiles === null ? `${processedFiles} files processed` : `${processedFiles} of ${totalFiles} files`,
  }
}
