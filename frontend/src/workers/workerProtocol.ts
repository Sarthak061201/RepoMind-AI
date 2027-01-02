import type { FileSymbolResult } from '../types/symbols'
import { validSymbols } from '../services/analysis/symbols/validateSymbols.ts'
import type { FileParsingResult } from '../types/parsing'
import { validParsing } from '../services/analysis/parsing/validateParsing.ts'
import type { JobIdentity, Measurements } from '../types/analysis'
import { sourceLimit } from '../utils/fileEligibility.ts'

type Ticket = JobIdentity & { path: string; blobSha: string }
export type Request = Ticket & { type: 'PROCESS_FILE'; content: string; last: boolean }
export type Reply =
  | (Ticket & { type: 'FILE_COMPLETED'; metrics: Measurements; parsing: FileParsingResult; symbols: FileSymbolResult })
  | (Ticket & { type: 'FILE_FAILED' })
  | { type: 'ERROR' }

function ticket(value: unknown): value is Ticket {
  if (!value || typeof value !== 'object') return false
  const v = value as Ticket
  return Number.isSafeInteger(v.jobId) && v.jobId > 0 && Number.isSafeInteger(v.repositoryId) && v.repositoryId > 0 &&
    typeof v.treeSha === 'string' && /^[a-f0-9]{40}$/i.test(v.treeSha) &&
    typeof v.blobSha === 'string' && /^[a-f0-9]{40}$/i.test(v.blobSha) &&
    typeof v.path === 'string' && !!v.path && v.path.length <= 4096
}

export function validRequest(value: unknown): value is Request {
  const v = value as Request
  return ticket(value) && Object.keys(v).length === 8 && v.type === 'PROCESS_FILE' && typeof v.content === 'string' && v.content.length <= sourceLimit && typeof v.last === 'boolean'
}

export function validReply(value: unknown): value is Exclude<Reply, { type: 'ERROR' }> {
  if (!ticket(value)) return false
  const v = value as Exclude<Reply, { type: 'ERROR' }>
  if (v.type === 'FILE_FAILED') return Object.keys(v).length === 6
  if (v.type !== 'FILE_COMPLETED' || !v.metrics || typeof v.metrics !== 'object') return false
  const { sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine, averageLine } = v.metrics
  return Object.keys(v).length === 9 && Object.keys(v.metrics).length === 7 &&
    [sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine].every(n => Number.isSafeInteger(n) && n >= 0) &&
    sizeBytes <= sourceLimit && characters <= sizeBytes && totalLines <= characters &&
    nonEmptyLines + blankLines === totalLines && longestLine <= characters &&
    Number.isFinite(averageLine) && averageLine >= 0 && averageLine <= longestLine && validParsing(v.parsing, v.path, v.metrics) &&
    validSymbols(v.symbols, v, v.parsing, v.metrics)
}
