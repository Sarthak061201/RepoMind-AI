import { dependencyCollector, buildDependencyIndex } from './dependencies/index.ts'
import { ingestionLimits as cap } from '../ingestion/ingestionLimits.ts'
import { planRepository, type Reference } from '../ingestion/plan.ts'
import { GitHubError, analysisCapacity } from '../github/githubClient.ts'
import { ZipError } from '../ingestion/zipProvider.ts'
import type { RepositoryProvider } from '../ingestion/repositoryProvider'
import type { AnalysisWarning, FileStatistics, SourceRun } from '../../types/analysis'
import type { RepositoryTree } from '../../types/repositoryTree'
import type { createSourceService } from '../github/sourceService'
import { validReply, type Request } from '../../workers/workerProtocol.ts'
import { summarizeEligibility } from '../../utils/fileEligibility.ts'
import { parsingSummary, supportedCount } from './parsing/languageRegistry.ts'
import { buildIndex } from './symbols/symbolIndex.ts'
import { resultBudget } from './resultBudget.ts'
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

  function start(tree: RepositoryTree, cache: Cache, provider?: RepositoryProvider, scope = '', resume = false, requestLimit = Infinity) {
    if (cancel) return
    if (provider && (provider.tree.nodes !== tree.nodes || provider.tree.repositoryId !== tree.repositoryId ||
        provider.tree.treeSha !== tree.treeSha)) return
    const plan = provider && planRepository(provider, cache.list(), scope, resume ? snapshot : undefined, requestLimit)
    const prior = plan?.resume
    if (resume && !prior) return
    const queue: Reference[] = plan?.queue ?? analysisQueue(cache.list()).map(cached => ({ ...cached, cached }))
    if (!queue.length) return
    const identity = { jobId: ++sequence, repositoryId: tree.repositoryId, treeSha: tree.treeSha }
    const startedAt = Date.now()
    const startTime = performance.now()
    const files = prior?.files.slice() ?? []
    const queuedFiles = queue.length + files.length
    const loaded = [...files, ...queue].map(ref => ref.path)
    const abort = new AbortController()
    let reservedBytes = prior?.reservedBytes ?? 0, requests = prior?.requests ?? 0
    let retrievedFiles = files.length
    let restoreBudget = !!prior && prior.index.items.length > 0
    let phase: SourceRun['phase'] = 'processing'
    let lastReport = -Infinity
    let pendingReport: ReturnType<typeof setTimeout> | undefined
    const supported = supportedCount(tree)
    const knownTreeFiles = tree.nodes.filter(node => node.type === 'file').length
    const eligibleTreeFiles = summarizeEligibility(tree).eligible
    const issues: SourceRun['issues'] = []
    const warnings: AnalysisWarning[] = prior?.warnings.filter(w => w.code === 'preview') ?? []
    let worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const collect = dependencyCollector(tree, files)
    const retention = resultBudget(files)
    function warn(warning: AnalysisWarning) {
      if (warnings.length < cap.warnings) warnings.push(warning)
    }
    let skippedFiles = 0, failedFiles = 0
    let current: typeof queue[number] | undefined
    let stopped = false

    function report(status: SourceRun['status']) {
      const delay = lastReport + 80 - performance.now()
      if (provider && !stopped && delay > 0) {
        pendingReport ??= setTimeout(() => {
          pendingReport = undefined
          if (!stopped) report('statistics')
        }, Math.ceil(delay))
        return
      }
      clearTimeout(pendingReport)
      pendingReport = undefined
      lastReport = performance.now()
      publish({
        issues: issues.slice(), scope: plan?.scope, phase, retrievedFiles, reservedBytes, requests,
        ...identity, status, startedAt, completedAt: stopped ? Date.now() : undefined,
        durationMs: performance.now() - startTime, currentPath: current?.path,
        knownTreeFiles, treePartial: tree.partial, eligibleTreeFiles, queuedFiles, processedFiles: files.length, skippedFiles, failedFiles,
        index: buildIndex(files), dependencies: buildDependencyIndex(files),
        syntax: parsingSummary(supported, loaded, files),
        partial: tree.partial || files.length < eligibleTreeFiles,
        files: files.slice(), warnings: warnings.slice(), ...summarize(files),
        ...percentages(files.length, skippedFiles, failedFiles, queuedFiles, eligibleTreeFiles),
      })
    }

    function finish(status: 'completed' | 'failed' | 'cancelled') {
      if (stopped) return
      stopped = true
      abort.abort()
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
      warn({ code: 'worker', severity: 'error', filePath: current?.path,
        message: 'The background worker is unavailable or stopped responding. Retry in a browser with Web Worker support.' })
      finish('failed')
    }

    function dispatch(content: string) {
      if (stopped || !current || !worker) return
      phase = 'processing'
      retrievedFiles++
      try {
        timer = setTimeout(fail, timeout)
        const budget = restoreBudget ? retention.symbolBudget() : undefined
        restoreBudget = false
        worker.postMessage({ ...identity, ...(budget && { budget }), type: 'PROCESS_FILE', path: current.path,
          blobSha: current.blobSha, content, last: queue.length === 0 } satisfies Request)
        report('statistics')
      } catch { fail() }
    }

    async function retrieve(ref: Reference, source: RepositoryProvider) {
      phase = 'retrieving'
      if (source.kind === 'github') requests++
      const deadline = new AbortController()
      const watchdog = setTimeout(() => deadline.abort(), 20_000)
      const signal = AbortSignal.any([abort.signal, deadline.signal])
      try {
        report('statistics')
        const { data } = await source.read(ref.node!, signal, true)
        signal.throwIfAborted()
        if (data.bytes !== ref.sizeBytes) throw new GitHubError('sizeMismatch')
        dispatch(data.text)
      } catch (error) {
        if (stopped) return
        failedFiles++
        issues.push({ path: ref.path, ingestion: 'failed', statistics: 'skipped' })
        warn({ code: 'retrieval', severity: 'warning', filePath: ref.path,
          message: error instanceof GitHubError || error instanceof ZipError ? error.message : 'Source retrieval failed.' })
        if (error instanceof GitHubError && ['limited', 'forbidden', 'network', 'server'].includes(error.code))
          return finish('failed')
        next()
      } finally {
        clearTimeout(watchdog)
      }
    }

    function next() {
      if (stopped || !worker) return
      clearTimeout(timer)
      while ((current = queue.shift())) {
        const content = current.cached && cache.read(current.cached)
        if (content !== undefined) {
          reservedBytes += current.sizeBytes
          return dispatch(content)
        }
        if (provider && (!current.cached || provider.kind === 'zip')) {
          if (provider.kind === 'github' && !analysisCapacity()) {
            warn({ code: 'quota', severity: 'warning', message: 'GitHub request budget reached. Retry later or use a local ZIP.' })
            return finish('completed')
          }
          reservedBytes += current.sizeBytes
          void retrieve(current, provider)
          return
        }
        skippedFiles++
        issues.push({ path: current.path, ingestion: 'skipped', statistics: 'skipped' })
        warn({ code: 'cache-miss', severity: 'warning', filePath: current.path,
          message: 'Skipped because the cached file expired or was evicted. Reopen it to retry.' })
      }
      finish('completed')
    }

    cancel = () => finish('cancelled')
    try {
      worker = factory()
      worker.onerror = event => { event.preventDefault(); fail() }
      worker.onmessageerror = fail
      worker.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (stopped || !current || phase !== 'processing') return
        if (!validReply(data)) return fail()
        if (data.jobId !== identity.jobId || data.repositoryId !== identity.repositoryId ||
            data.treeSha !== identity.treeSha || data.path !== current.path || data.blobSha !== current.blobSha) return
        const { path, extension, inferredLanguage, sizeBytes } = current
        if (data.type === 'FILE_FAILED' || data.metrics.sizeBytes !== sizeBytes) {
          failedFiles++
          issues.push({ path, ingestion: 'retrieved', statistics: 'failed' })
          warn({ code: 'file', filePath: path, severity: 'warning', message: 'Could not calculate file statistics.' })
        } else {
          const result: FileStatistics = {
            path, extension, inferredLanguage, blobSha: current.blobSha, ingestion: 'retrieved',
            dependencies: collect(path, current.blobSha, data.parsing, data.imports),
            statistics: 'completed', parsing: data.parsing, symbols: data.symbols, ...data.metrics,
          }
          if (retention.retain(result) && !warnings.some(w => w.code === 'preview')) {
            warn({ code: 'preview', severity: 'warning',
              message: 'Syntax preview or diagnostic limit reached. File statistics continue.' })
          }
          files.push(result)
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
