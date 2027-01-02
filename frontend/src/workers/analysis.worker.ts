import { measure } from '../services/analysis/sourceStatistics.ts'
import { validRequest, type Reply } from './workerProtocol.ts'

function processFile(data: unknown): Reply {
  if (!validRequest(data)) return { type: 'ERROR' }
  const { jobId, repositoryId, treeSha, path } = data
  const ticket = { jobId, repositoryId, treeSha, path }
  try {
    return { ...ticket, type: 'FILE_COMPLETED', metrics: measure(data.content) }
  } catch {
    return { ...ticket, type: 'FILE_FAILED' }
  }
}

self.onmessage = (event: MessageEvent<unknown>) => self.postMessage(processFile(event.data))
