import type { Measurements } from '../../../types/analysis'
import type { FileParsingResult } from '../../../types/parsing'
import { importKinds, importLimits as cap, type Extraction } from '../../../types/dependencies.ts'
import { range } from '../parsing/validateParsing.ts'

function text(s: unknown, max: number) {
  return typeof s === 'string' && s.length <= max && !/[\p{Cc}\p{Bidi_Control}]/u.test(s)
}

export function validExtraction(value: unknown, parsing: FileParsingResult, metrics: Measurements) {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return false
  const { items, status, durationMs } = value as Extraction
  if (!Array.isArray(items) || items.length > cap.file || Object.keys(items).length !== items.length ||
      !Number.isFinite(durationMs) || durationMs < 0) return false
  if (parsing.status === 'unsupported') return status === 'unsupported' && !items.length
  if (parsing.status === 'failed') return status === 'skipped' && !items.length
  if (status === 'failed') return !items.length
  if (status !== 'partial' && status !== 'complete') return false
  let last = -1
  for (const item of items) {
    if (!item || Object.keys(item).length !== 5 || !importKinds.includes(item.kind) ||
        (parsing.language === 'Python') !== (item.kind === 'python' || item.kind === 'from') ||
        typeof item.typeOnly !== 'boolean' ||
        (item.specifier === null ? !['dynamic', 'require'].includes(item.kind) : !text(item.specifier, cap.specifier)) ||
        !Array.isArray(item.names) || item.names.length > cap.names || Object.keys(item.names).length !== item.names.length ||
        !item.names.every(n => text(n, cap.name)) || !range(item.range, metrics) ||
        Object.keys(item.range).length !== 6 || item.range.from >= item.range.to || item.range.from < last) return false
    last = item.range.from
  }
  return true
}
