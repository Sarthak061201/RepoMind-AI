import type { Extraction } from '../types/dependencies'
import { validExtraction } from '../services/analysis/dependencies/validate.ts'
import { symbolLimits, type FileSymbolResult } from '../types/symbols.ts'
import { validSymbols } from '../services/analysis/symbols/validateSymbols.ts'
import type { FileParsingResult } from '../types/parsing'
import { validParsing } from '../services/analysis/parsing/validateParsing.ts'
import type { JobIdentity, Measurements } from '../types/analysis'
import { sourceLimit } from '../utils/fileEligibility.ts'

type Ticket = JobIdentity & { path: string; blobSha: string | null }
export type Request = Ticket & { type: 'PROCESS_FILE'; content: string; last: boolean; budget?: { remaining: number; bytes: number } }
export type Reply =
  | (Ticket & { type: 'FILE_COMPLETED'; metrics: Measurements; parsing: FileParsingResult; symbols: FileSymbolResult; imports?: Extraction })
  | (Ticket & { type: 'FILE_FAILED' })
  | { type: 'ERROR' }

function ticket(value: unknown): value is Ticket {
  if (!value || typeof value !== 'object') return false
  const v = value as Ticket
  if (!Number.isSafeInteger(v.jobId) || v.jobId <= 0 ||
      typeof v.path !== 'string' || !v.path || v.path.length > 4096) return false
  if (typeof v.repositoryId === 'number') {
    return Number.isSafeInteger(v.repositoryId) && v.repositoryId > 0 &&
      typeof v.treeSha === 'string' && /^[a-f0-9]{40}$/i.test(v.treeSha) &&
      typeof v.blobSha === 'string' && /^[a-f0-9]{40}$/i.test(v.blobSha)
  }
  return typeof v.repositoryId === 'string' && /^zip:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.repositoryId) &&
    v.treeSha === null && v.blobSha === null
}

export function validRequest(value: unknown): value is Request {
  const v = value as Request
  if (!ticket(value) || v.type !== 'PROCESS_FILE' || typeof v.content !== 'string' ||
      v.content.length > sourceLimit || typeof v.last !== 'boolean') return false
  if (!Object.hasOwn(v, 'budget')) return Object.keys(v).length === 8
  const b = v.budget
  return Object.keys(v).length === 9 && !!b && Object.keys(b).length === 2 &&
    Number.isSafeInteger(b.remaining) && b.remaining >= 0 && b.remaining <= symbolLimits.job &&
    Number.isSafeInteger(b.bytes) && b.bytes >= 0 && b.bytes <= symbolLimits.jobBytes
}

export function validReply(value: unknown): value is Exclude<Reply, { type: 'ERROR' }> {
  if (!ticket(value)) return false
  const v = value as Exclude<Reply, { type: 'ERROR' }>
  if (v.type === 'FILE_FAILED') return Object.keys(v).length === 6
  if (v.type !== 'FILE_COMPLETED' || !v.metrics || typeof v.metrics !== 'object') return false
  const { sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine, averageLine } = v.metrics
  const extended = Object.hasOwn(v, 'imports')
  return Object.keys(v).length === (extended ? 10 : 9) && Object.keys(v.metrics).length === 7 &&
    [sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine].every(n => Number.isSafeInteger(n) && n >= 0) &&
    sizeBytes <= sourceLimit && characters <= sizeBytes && totalLines <= characters &&
    nonEmptyLines + blankLines === totalLines && longestLine <= characters &&
    Number.isFinite(averageLine) && averageLine >= 0 && averageLine <= longestLine && validParsing(v.parsing, v.path, v.metrics) &&
    validSymbols(v.symbols, v, v.parsing, v.metrics) && (!extended || validExtraction(v.imports, v.parsing, v.metrics))
}
