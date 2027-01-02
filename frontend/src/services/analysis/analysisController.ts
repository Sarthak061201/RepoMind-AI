import type { AnalysisWarning, FileStatistics, SourceRun } from '../../types/analysis'
import type { RepositoryTree } from '../../types/repositoryTree'
import type { createSourceService } from '../github/sourceService'
import { validReply, type Request } from '../../workers/workerProtocol.ts'
import { summarizeEligibility } from '../../utils/fileEligibility.ts'
import { parsingSummary, supportedCount } from './parsing/languageRegistry.ts'
import { buildIndex } from './symbols/symbolIndex.ts'
import { symbolLimits } from '../../types/symbols.ts'
import { analysisQueue } from './analysisQueue.ts'
import { percentages, summarize } from './sourceStatistics.ts'

function createWorker() {
  return new Worker(new URL('../../workers/analysis.worker.ts', import.meta.url), { type: 'module' })
}

type Cache = Pick<ReturnType<typeof createSourceService>, 'list' | 'read'>

export function createAnalysisController(factory = createWorker, timeout = 30_000) {
  const listeners = new Set<() => void>()
  let sequence = 0
  let snapshot: SourceRun | undefined
  let cancel: (() => void) | undefined

  function publish(value?: SourceRun) {
    snapshot = value
    for (const listener of listeners) listener()
  }

  function start(tree: RepositoryTree, cache: Cache) {
    if (cancel) return
    const queue = analysisQueue(cache.list())
    if (!queue.length) return
    const identity = { jobId: ++sequence, repositoryId: tree.repositoryId, treeSha: tree.treeSha }
    const startedAt = Date.now()
    const startTime = performance.now()
    const queuedFiles = queue.length
    const loaded = queue.map(ref => ref.path)
    const supported = supportedCount(tree)
    const eligibleTreeFiles = summarizeEligibility(tree).eligible
    const files: FileStatistics[] = []
    const warnings: AnalysisWarning[] = []
    let worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let symbolCount = 0, symbolBytes = 0
    let skippedFiles = 0, failedFiles = 0
    let current: typeof queue[number] | undefined
    let stopped = false

    function report(status: SourceRun['status']) {
      publish({
        ...identity, status, startedAt, completedAt: stopped ? Date.now() : undefined,
        durationMs: performance.now() - startTime, currentPath: current?.path,
        eligibleTreeFiles, queuedFiles, processedFiles: files.length, skippedFiles, failedFiles,
        index: buildIndex(files),
        syntax: parsingSummary(supported, loaded, files),
        partial: tree.partial || files.length < eligibleTreeFiles,
        files: files.slice(), warnings: warnings.slice(), ...summarize(files),
        ...percentages(files.length, skippedFiles, failedFiles, queuedFiles, eligibleTreeFiles),
      })
    }

    function finish(status: 'completed' | 'failed' | 'cancelled') {
      if (stopped) return
      stopped = true
      clearTimeout(timer)
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        worker.terminate()
      }
      queue.length = 0
      current = undefined
      cancel = undefined
      report(status)
    }

    function fail() {
      if (stopped) return
      warnings.push({ code: 'worker', severity: 'error', filePath: current?.path,
        message: 'The background worker is unavailable or stopped responding. Retry in a browser with Web Worker support.' })
      finish('failed')
    }

    function next() {
      if (stopped || !worker) return
      clearTimeout(timer)
      while ((current = queue.shift())) {
        const content = cache.read(current)
        if (content === undefined) {
          skippedFiles++
          warnings.push({ code: 'cache-miss', severity: 'warning', filePath: current.path,
            message: 'Skipped because the cached file expired or was evicted. Reopen it to retry.' })
          continue
        }
        try {
          timer = setTimeout(fail, timeout)
          worker.postMessage({ ...identity, type: 'PROCESS_FILE', path: current.path,
            blobSha: current.blobSha, content, last: queue.length === 0 } satisfies Request)
        } catch {
          fail()
          return
        }
        report('statistics')
        return
      }
      finish('completed')
    }

    cancel = () => finish('cancelled')
    try {
      worker = factory()
      worker.onerror = event => { event.preventDefault(); fail() }
      worker.onmessageerror = fail
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (stopped || !current) return
        if (!validReply(data)) return fail()
        if (data.jobId !== identity.jobId || data.repositoryId !== identity.repositoryId ||
            data.treeSha !== identity.treeSha || data.path !== current.path || data.blobSha !== current.blobSha) return
        const { path, extension, inferredLanguage, sizeBytes } = current
        if (data.type === 'FILE_FAILED' || data.metrics.sizeBytes !== sizeBytes) {
          failedFiles++
          warnings.push({ code: 'file', filePath: path, severity: 'warning', message: 'Could not calculate file statistics.' })
        } else {
          const { symbols, parsing } = data
          if ('items' in symbols) {
            symbolCount += symbols.items.length
            symbolBytes += symbols.bytes
            if (symbolCount > symbolLimits.job || symbolBytes > symbolLimits.jobBytes) return fail()
          }
          files.push({ path, extension, inferredLanguage, blobSha: current.blobSha, parsing, symbols, ...data.metrics })
        }
        next()
      }
      next()
    } catch {
      fail()
    }
  }

  return {
    start, cancel: () => cancel?.(),
    clear() { cancel?.(); publish() },
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
