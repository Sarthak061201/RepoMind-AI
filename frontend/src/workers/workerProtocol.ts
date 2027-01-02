import type { JobIdentity, Measurements } from '../types/analysis'
import { sourceLimit } from '../utils/fileEligibility.ts'

type Ticket = JobIdentity & { path: string }
export type Request = Ticket & { type: 'PROCESS_FILE'; content: string }
export type Reply =
  | (Ticket & { type: 'FILE_COMPLETED'; metrics: Measurements })
  | (Ticket & { type: 'FILE_FAILED' })
  | { type: 'ERROR' }

function ticket(value: unknown): value is Ticket {
  if (!value || typeof value !== 'object') return false
  const v = value as Ticket
  return Number.isSafeInteger(v.jobId) && Number.isSafeInteger(v.repositoryId) &&
    typeof v.treeSha === 'string' && !!v.treeSha && typeof v.path === 'string' && !!v.path
}

export function validRequest(value: unknown): value is Request {
  const v = value as Request
  return ticket(value) && v.type === 'PROCESS_FILE' && typeof v.content === 'string' && v.content.length <= sourceLimit
}

export function validReply(value: unknown): value is Exclude<Reply, { type: 'ERROR' }> {
  if (!ticket(value)) return false
  const v = value as Exclude<Reply, { type: 'ERROR' }>
  if (v.type === 'FILE_FAILED') return true
  if (v.type !== 'FILE_COMPLETED' || !v.metrics || typeof v.metrics !== 'object') return false
  const { sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine, averageLine } = v.metrics
  return Object.keys(v.metrics).length === 7 &&
    [sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine].every(n => Number.isSafeInteger(n) && n >= 0) &&
    sizeBytes <= sourceLimit && characters <= sizeBytes && totalLines <= characters &&
    nonEmptyLines + blankLines === totalLines && longestLine <= characters &&
    Number.isFinite(averageLine) && averageLine >= 0 && averageLine <= longestLine
}
