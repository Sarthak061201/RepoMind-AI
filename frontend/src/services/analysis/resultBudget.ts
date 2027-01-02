import type { FileStatistics } from '../../types/analysis'
import { symbolLimits } from '../../types/symbols.ts'
import { ingestionLimits as cap } from '../ingestion/ingestionLimits.ts'

// Account only validated worker records. A continuation starts with the retained records.
export function resultBudget(files: FileStatistics[]) {
  let previews = cap.previews, diagnostics = cap.diagnostics
  let remaining = symbolLimits.job, bytes = symbolLimits.jobBytes

  function count({ parsing, symbols }: FileStatistics) {
    if ('preview' in parsing) {
      previews -= parsing.preview.length
      diagnostics -= parsing.diagnostics.length
    }
    if ('items' in symbols) {
      remaining -= symbols.items.length
      bytes -= symbols.bytes
    }
  }
  files.forEach(count)

  return {
    symbolBudget: () => ({ remaining, bytes }),
    retain(file: FileStatistics) {
      const { parsing, symbols } = file
      if ('items' in symbols && (symbols.items.length > remaining || symbols.bytes > bytes)) {
        file.symbols = { status: 'partial', items: [], bytes: 0, warnings: ['job'], durationMs: symbols.durationMs }
      }
      const clipped = 'preview' in parsing &&
        (parsing.preview.length > previews || parsing.diagnostics.length > diagnostics)
      if (clipped) {
        file.parsing = { ...parsing, preview: parsing.preview.slice(0, previews),
          diagnostics: parsing.diagnostics.slice(0, diagnostics), truncated: true }
      }
      count(file)
      return clipped
    },
  }
}
