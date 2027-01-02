import type { Extraction } from '../types/dependencies'
import { extractImports } from '../services/analysis/dependencies/extract.ts'
import { extractSymbols, newBudget } from '../services/analysis/symbols/symbolExtractor.ts'
import type { FileSymbolResult } from '../types/symbols'
import { measure } from '../services/analysis/sourceStatistics.ts'
import { createParserManager } from '../services/analysis/parsing/parserManager.ts'
import { languageFor } from '../services/analysis/parsing/languageRegistry.ts'
import { sourceLimit } from '../utils/fileEligibility.ts'
import type { JobIdentity } from '../types/analysis'
import { validRequest, type Reply } from './workerProtocol.ts'

const budget = newBudget()
const manager = createParserManager()
let job: JobIdentity | undefined
let busy = false

async function processFile(data: unknown): Promise<Reply> {
  if (busy || !validRequest(data)) return { type: 'ERROR' }
  const { jobId, repositoryId, treeSha, path, blobSha } = data
  if (!job && data.budget) Object.assign(budget, data.budget)
  job ??= { jobId, repositoryId, treeSha }
  if (job.jobId !== jobId || job.repositoryId !== repositoryId || job.treeSha !== treeSha) return { type: 'ERROR' }
  const ticket = { jobId, repositoryId, treeSha, path, blobSha }
  busy = true
  try {
    const metrics = measure(data.content)
    if (metrics.sizeBytes > sourceLimit) return { ...ticket, type: 'FILE_FAILED' }
    const language = languageFor(path)
    let imports: Extraction = { status: language ? 'skipped' : 'unsupported', items: [], durationMs: 0 }
    let symbols: FileSymbolResult = { status: language ? 'skipped' : 'unsupported' }
    const parsing = language ? await manager.parse(language, data.content, tree => {
      try { symbols = extractSymbols(tree, language, ticket, budget) }
      catch { symbols = { status: 'failed' } }
      try { imports = extractImports(tree, language) }
      catch { imports = { status: 'failed', items: [], durationMs: 0 } }
    }) : { status: 'unsupported' as const }
    return { ...ticket, type: 'FILE_COMPLETED', metrics, parsing, symbols, imports }
  } catch {
    return { ...ticket, type: 'FILE_FAILED' }
  } finally {
    busy = false
    if (data.last) manager.dispose()
  }
}

self.onmessage = async (event: MessageEvent<unknown>) => self.postMessage(await processFile(event.data))
