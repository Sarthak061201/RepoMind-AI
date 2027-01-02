import { limits, type FileParsingResult, type SourceRange } from '../../../types/parsing.ts'
import type { Measurements } from '../../../types/analysis'
import { languageFor } from './languageRegistry.ts'

const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const duration = (n: number) => Number.isFinite(n) && n >= 0
const label = (s: string) => typeof s === 'string' && /^[a-zA-Z_][a-zA-Z_0-9]{0,95}$/.test(s)

export function range(r: SourceRange, m: Measurements) {
  return r && [r.from, r.to, r.startLine, r.endLine, r.startColumn, r.endColumn].every(count) &&
    r.from <= r.to && r.to <= m.sizeBytes && r.startLine <= r.endLine && r.endLine <= m.totalLines &&
    (r.startLine !== 0 || r.from === r.startColumn) && (r.endLine !== 0 || r.to === r.endColumn) &&
    r.startColumn <= m.longestLine * 2 && r.endColumn <= m.longestLine * 2 &&
    r.startLine + r.startColumn <= r.from && r.endLine + r.endColumn <= r.to &&
    (r.startLine === r.endLine ? r.endColumn - r.startColumn === r.to - r.from :
      r.to - r.from >= r.endLine - r.startLine + r.endColumn)
}

export function validParsing(input: unknown, path: string, metrics: Measurements): input is FileParsingResult {
  if (!input || typeof input !== 'object') return false
  const result = input as FileParsingResult
  const language = languageFor(path)
  const keys = Object.keys(input).length
  if (result.status === 'unsupported') return !language && keys === 1
  if (!language || result.language !== language) return false
  if (result.status === 'failed') return keys === 3 && ['runtime', 'grammar', 'parse'].includes(result.reason)
  if (result.status !== 'parsed' && result.status !== 'parsed-with-errors') return false
  const { visited, named, maxDepth, errors, missing, diagnostics, preview } = result
  if (keys !== 14 || !label(result.root) || ![visited, named, maxDepth, errors, missing].every(count) ||
      visited > limits.visited || maxDepth >= visited || named > visited || errors + missing > visited ||
      (result.status === 'parsed' && errors + missing > 0) ||
      !duration(result.parseMs) || !duration(result.initMs) ||
      typeof result.incomplete !== 'boolean' || typeof result.truncated !== 'boolean' ||
      !Array.isArray(diagnostics) || diagnostics.length !== Math.min(errors + missing, limits.diagnostics) ||
      !Array.isArray(preview) || !preview.length || preview.length > Math.min(named, limits.preview)) return false
  for (const d of diagnostics) {
    if (!range(d, metrics) || Object.keys(d).length !== 7 || (d.kind !== 'missing' && d.kind !== 'error')) return false
  }
  if (preview[0]?.hasError !== (result.status === 'parsed-with-errors')) return false
  const parents: SourceRange[] = []
  for (const node of preview) {
    if (!range(node, metrics) || Object.keys(node).length !== 9 || !label(node.type) ||
        !count(node.depth) || node.depth >= limits.depth || node.depth > parents.length ||
        typeof node.hasError !== 'boolean') return false
    const parent = parents[node.depth - 1]
    if (parent ? node.from < parent.from || node.to > parent.to : parents.length || node.type !== result.root) return false
    parents.length = node.depth
    parents.push(node)
  }
  return true
}
