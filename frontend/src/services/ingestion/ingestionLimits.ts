import { appConfig } from '../../config/app.config.ts'
import { aggregateBytes } from '../../utils/fileEligibility.ts'

// Analysis budgets include cached reads, attempts and manual continuations.
export const ingestionLimits = {
  bytes: aggregateBytes, files: Math.min(appConfig.limits.maxRepositoryFiles, 2000),
  previews: 4500, diagnostics: 600, warnings: 50,
}

export const zipLimits = {
  upload: 50 * 1024 ** 2, expanded: Math.min(aggregateBytes, 50 * 1024 ** 2),
  entries: 5000, files: ingestionLimits.files, ratio: 100, depth: 64,
}
