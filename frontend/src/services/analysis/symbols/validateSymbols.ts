import type { Measurements } from '../../../types/analysis'
import type { FileParsingResult, SourceRange } from '../../../types/parsing'
import { issues, kinds, modifiers, symbolLimits as cap, type CodeSymbol, type FileSymbolResult,
  type SymbolFile } from '../../../types/symbols.ts'
import { range } from '../parsing/validateParsing.ts'
import { sameFile, symbolId, validName } from './symbolIndex.ts'

function inside(inner: SourceRange, outer: SourceRange) {
  return inner.from >= outer.from && inner.to <= outer.to &&
    inner.startLine >= outer.startLine && inner.endLine <= outer.endLine
}

function list(value: unknown, limit: number) {
  return Array.isArray(value) && value.length <= limit && Object.keys(value).length === value.length
}

function validDetails(s: CodeSymbol, metrics: Measurements) {
  const n = s.parameterCount
  if (n !== null && (!Number.isSafeInteger(n) || n < 0 || n > metrics.sizeBytes)) return false
  if (!list(s.parameters, cap.parameters) || s.parameters.length !== Math.min(n ?? 0, cap.parameters)) return false
  for (const p of s.parameters) {
    if (!p || Object.keys(p).length !== 5 || (p.name !== null && !validName(p.name)) ||
        p.complex !== (p.name === null) || ![p.rest, p.optional, p.hasDefault].every(v => typeof v === 'boolean')) return false
  }
  return list(s.modifiers, modifiers.length) && s.modifiers.every(m => modifiers.includes(m)) &&
    new Set(s.modifiers).size === s.modifiers.length && list(s.decorators, 12) && s.decorators.every(validName)
}

export function validSymbols(input: unknown, file: SymbolFile, parsing: FileParsingResult, metrics: Measurements) {
  if (!input || typeof input !== 'object') return false
  const result = input as FileSymbolResult
  const keys = Object.keys(input).length
  if (parsing.status === 'unsupported') return keys === 1 && result.status === 'unsupported'
  if (parsing.status === 'failed') return keys === 1 && result.status === 'skipped'
  if (result.status === 'failed') return keys === 1
  if (result.status !== 'extracted' && result.status !== 'partial') return false
  if (keys !== 5 || !list(result.items, cap.file) || !list(result.warnings, Object.keys(issues).length) ||
      result.warnings.some(w => typeof w !== 'string' || !Object.hasOwn(issues, w)) ||
      !!result.warnings.length !== (result.status === 'partial') ||
      !Number.isFinite(result.durationMs) || result.durationMs < 0) return false
  const stack: CodeSymbol[] = []
  const ids = new Set<string>()
  const encoder = new TextEncoder()
  let bytes = 0
  for (const s of result.items) {
    if (!s || Object.keys(s).length !== 19 || !sameFile(s, file) || s.language !== parsing.language ||
        !validName(s.name) || !kinds.includes(s.kind) || typeof s.hasSyntaxErrors !== 'boolean' ||
        typeof s.incomplete !== 'boolean' || !Number.isSafeInteger(s.depth) || s.depth < 0 ||
        s.depth >= cap.depth || s.depth > stack.length || !validDetails(s, metrics)) return false
    const parent = stack[s.depth - 1]
    const qualified = parent ? parent.qualifiedName + '.' + s.name : s.name
    const d = s.declarationRange, r = s.nameRange
    if (s.parentId !== (parent?.id ?? null) || s.qualifiedName !== qualified || qualified.length > cap.qualified ||
        !range(d, metrics) || !range(r, metrics) || Object.keys(d).length !== 6 || Object.keys(r).length !== 6 ||
        !inside(r, d) || r.to - r.from !== s.name.length || r.startLine !== r.endLine ||
        (parent && !inside(d, parent.declarationRange)) ||
        s.id !== symbolId(file, s.kind, qualified, d.from) || ids.has(s.id)) return false
    bytes += encoder.encode(JSON.stringify(s)).length + 1
    if (bytes > cap.fileBytes) return false
    ids.add(s.id)
    stack.length = s.depth
    stack.push(s)
  }
  return result.bytes === bytes
}
