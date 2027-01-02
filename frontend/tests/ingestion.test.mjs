import test from 'node:test'
import assert from 'node:assert/strict'
import { createAnalysisController } from '../src/services/analysis/analysisController.ts'
import { resultBudget } from '../src/services/analysis/resultBudget.ts'
import { measure } from '../src/services/analysis/sourceStatistics.ts'
import { createSourceService } from '../src/services/github/sourceService.ts'
import { analysisCapacity, getRepository, quotaError } from '../src/services/github/githubClient.ts'
import { githubProvider } from '../src/services/ingestion/repositoryProvider.ts'
import { planRepository } from '../src/services/ingestion/plan.ts'
import { aggregateBytes } from '../src/utils/fileEligibility.ts'
import { validRequest } from '../src/workers/workerProtocol.ts'
import { symbolLimits } from '../src/types/symbols.ts'

const { AbortController, Response, crypto, queueMicrotask, setImmediate } = globalThis
const repo = { id: 1, name: 'Demo', owner: 'Org', url: 'https://github.com/Org/Demo',
  private: false, visibility: 'public', defaultBranch: 'main' }
const signal = new AbortController().signal
const empty = { list: () => [], read: () => undefined }
function git(paths) {
  const nodes = paths.map((path, i) => ({
    path, name: path.split('/').at(-1), type: 'file', size: 3, sha: String(i).padStart(40, '0'), mode: '100644',
  }))
  return githubProvider(repo, { repositoryId: repo.id, treeSha: 'a'.repeat(40), branch: 'main',
    owner: repo.owner, repositoryName: repo.name, nodes, partial: false })
}

function local(count, text = 'x\n\n', extension = 'txt') {
  const tree = { repositoryId: 'zip:' + crypto.randomUUID(), treeSha: null, partial: false,
    nodes: Array.from({ length: count }, (_, i) => {
      const path = i + '.' + extension
      return { path, name: path, size: text.length, local: true, type: 'file', mode: null, sha: null }
    }) }
  return { tree, kind: 'zip', accepts: node => tree.nodes.includes(node), dispose() {},
    async read() { return { data: { text, bytes: text.length }, limits: null } } }
}

function worker() {
  return {
    terminate() {},
    postMessage(request) {
      assert.ok(validRequest(request))
      const { content, last, ...ticket } = request
      assert.equal(typeof last, 'boolean')
      queueMicrotask(() => this.onmessage?.({ data: { ...ticket, type: 'FILE_COMPLETED',
        metrics: measure(content), parsing: { status: 'unsupported' }, symbols: { status: 'unsupported' } } }))
    },
  }
}

function run(controller, provider, cache = empty, resume = false) {
  return new Promise(resolve => {
    const unsubscribe = controller.subscribe(() => {
      const result = controller.snapshot()
      if (result?.status === 'statistics') return
      unsubscribe()
      resolve(result)
    })
    controller.start(provider.tree, cache, provider, '', resume)
  })
}

test('unknown quota starts small, deduplicates and prioritizes cached paths and supported languages', () => {
  const provider = git(['doc.md', 'other.js', 'src/main.ts', 'src/.env', 'd.txt', 'e.txt', 'f.txt', 'g.txt'])
  provider.tree.nodes.push(provider.tree.nodes[0])
  const plan = planRepository(provider, [{ repositoryId: 1, treeSha: provider.tree.treeSha, path: 'doc.md', blobSha: '0'.repeat(40), sizeBytes: 3 }])
  assert.equal(plan.capacity, 5)
  assert.equal(plan.requests, 5)
  assert.equal(plan.needed, 6)
  assert.equal(planRepository(provider, [], '', undefined, 2).requests, 2)
  assert.deepEqual(plan.queue.slice(0, 3).map(x => x.path), ['doc.md', 'src/main.ts', 'other.js'])
  assert.ok(plan.limited)
})

test('repository job runs sequentially past cache capacity and leaves the preview untouched', async t => {
  const provider = local(70)
  const cache = createSourceService(provider, provider.tree, () => {}, () => {})
  t.after(cache.dispose)
  await cache.select(provider.tree.nodes[5])
  const before = cache.list()
  const original = provider.read
  let active = 0, peak = 0, calls = 0
  provider.read = async () => {
    calls++
    peak = Math.max(peak, ++active)
    const data = await original()
    active--
    return data
  }
  const result = await run(createAnalysisController(worker), provider, cache)
  assert.equal(result.processedFiles, 70)
  assert.equal(result.syntax.unsupported, 70)
  assert.equal(result.totalLines, 140)
  assert.equal(result.blankLines, 70)
  assert.equal(result.totalProcessedBytes, 210)
  assert.equal(result.coverage, 100)
  assert.equal(result.partial, false)
  assert.equal(result.requests, 0)
  assert.equal(peak, 1)
  assert.equal(calls, 69)
  assert.deepEqual(cache.list(), before)
  assert.ok(!JSON.stringify(result).includes('"content"'))
})

test('failure preserves measurements and retry excludes successes while charging attempted bytes', async () => {
  const provider = local(4)
  provider.tree.partial = true
  const controller = createAnalysisController(worker)
  const original = provider.read
  provider.read = async node => {
    if (node.path === '1.txt') throw Error('private')
    return original()
  }
  const first = await run(controller, provider)
  assert.equal(first.failedFiles, 1)
  assert.deepEqual(first.issues, [{ path: '1.txt', ingestion: 'failed', statistics: 'skipped' }])
  assert.equal(first.retrievedFiles, 3)
  assert.equal(first.coverage, 75)
  assert.ok(!JSON.stringify(first).includes('private'))
  assert.equal(planRepository(provider, [], '', { ...first, reservedBytes: aggregateBytes }).queue.length, 0)
  assert.equal(planRepository(local(4), [], '', first).queue.length, 4)
  assert.equal(planRepository(provider, [], '', { ...first, treeSha: 'changed' }).queue.length, 4)
  provider.read = original
  const second = await run(controller, provider, empty, true)
  assert.equal(second.coverage, 100)
  assert.equal(second.partial, true)
  assert.equal(second.reservedBytes, 15)
  assert.equal(new Set(second.files.map(f => f.path)).size, 4)
  assert.equal(second.totalLines, 8)
})

test('cancel stops acquisition, preserves completed work and rejects late data after replacement', async () => {
  const controller = createAnalysisController(worker)
  const provider = local(5)
  const original = provider.read
  let late, aborted
  provider.read = async (node, signal) => {
    if (node.path !== '1.txt') return original()
    aborted = signal
    return new Promise(resolve => {
      late = resolve
      queueMicrotask(controller.cancel)
    })
  }
  const result = await run(controller, provider)
  assert.equal(result.processedFiles, 1)
  assert.equal(result.status, 'cancelled')
  assert.equal(aborted.aborted, true)
  controller.clear()
  const replacement = local(2)
  const next = await run(controller, replacement)
  late(await original())
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(controller.snapshot(), next)
  assert.equal(next.repositoryId, replacement.tree.repositoryId)
})

test('real worker keeps statistics and bounded previews after aggregate symbol exhaustion', async t => {
  const provider = local(35, 'function a(){}\n'.repeat(40), 'js')
  const previous = symbolLimits.job
  symbolLimits.job = 3
  t.after(() => { symbolLimits.job = previous; delete globalThis.self })
  const w = { terminate() {} }
  globalThis.self = { postMessage: data => w.onmessage({ data }) }
  await import('../src/workers/analysis.worker.ts')
  w.postMessage = data => globalThis.self.onmessage({ data })
  const result = await run(createAnalysisController(() => w), provider)
  assert.equal(result.status, 'completed')
  assert.equal(result.processedFiles, 35)
  assert.equal(result.syntax.parsed, 35)
  assert.equal(result.index.items.length, 3)
  assert.ok(result.index.partial)
  assert.equal(result.files.reduce((n, f) => n + f.parsing.preview.length, 0), 4500)
  assert.ok(result.warnings.some(w => w.code === 'preview'))
})

test('bounded warnings do not cap failure counts', async () => {
  const provider = local(60)
  provider.read = async () => { throw Error() }
  const result = await run(createAnalysisController(worker), provider)
  assert.equal(result.failedFiles, 60)
  assert.equal(result.warnings.length, 50)
  assert.equal(result.coverage, 0)
})

test('cancelling GitHub acquisition aborts the actual fetch signal and stops scheduling', async t => {
  const controller = createAnalysisController(worker)
  let transport
  const network = t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    transport = signal
    signal.addEventListener('abort', () => reject(signal.reason))
  }))
  const pending = run(controller, git(['a.txt', 'b.txt']))
  controller.cancel()
  assert.equal((await pending).status, 'cancelled')
  assert.equal(transport.aborted, true)
  assert.equal(network.mock.callCount(), 1)
})

test('GitHub provider shares quota, prevents blocked reads, and stops at navigation reserve', async t => {
  const provider = git(['a.txt', 'b.txt', 'c.txt', 'd.txt', '.env'])
  const headers = remaining => ({ 'x-ratelimit-remaining': String(remaining), 'x-ratelimit-limit': '60' })
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('abc', { headers: headers(5) }))
  await assert.rejects(provider.read(provider.tree.nodes.at(-1), signal))
  await assert.rejects(provider.read({ ...provider.tree.nodes[0] }, signal))
  assert.equal(mock.mock.callCount(), 0)
  mock.mock.mockImplementationOnce(async () => new Response('{}', { headers: headers(8) }))
  await getRepository(repo.url, signal)
  assert.equal(planRepository(provider, []).requests, 3)
  const result = await run(createAnalysisController(worker), provider)
  assert.equal(result.processedFiles, 1)
  assert.equal(result.requests, 1)
  assert.equal(result.coverage, 25)
  assert.equal(analysisCapacity(), 0)
  await assert.rejects(provider.read(provider.tree.nodes[1], signal, true), { code: 'limited' })
  assert.equal(mock.mock.callCount(), 2)
})

test('Retry-After blocks manual and scheduled retrieval without automatic retry', async t => {
  const provider = git(['a.txt'])
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('{}',
    { status: 429, headers: { 'Retry-After': '60' } }))
  await assert.rejects(provider.read(provider.tree.nodes[0], signal), { code: 'limited' })
  assert.ok(quotaError().retryAt > Date.now())
  assert.equal(planRepository(provider, []).queue.length, 0)
  await assert.rejects(provider.read(provider.tree.nodes[0], signal), { code: 'limited' })
  assert.equal(mock.mock.callCount(), 1)
})

test('retained syntax and symbol data consume the continuation allowance', () => {
  const previous = { parsing: { preview: Array(4499), diagnostics: Array(599) },
    symbols: { items: Array(symbolLimits.job), bytes: symbolLimits.jobBytes } }
  const budget = resultBudget([previous])
  assert.deepEqual(budget.symbolBudget(), { remaining: 0, bytes: 0 })
  const next = { parsing: { preview: [1, 2], diagnostics: [3, 4] },
    symbols: { items: [{}], bytes: 10, durationMs: 2 } }
  assert.equal(budget.retain(next), true)
  assert.deepEqual(next.parsing.preview, [1])
  assert.deepEqual(next.parsing.diagnostics, [3])
  assert.equal(next.symbols.status, 'partial')
  assert.equal(next.symbols.items.length, 0)
})

test('same-path preview references cannot cross ZIP snapshots', async t => {
  const first = local(1)
  const second = local(1)
  const cache = createSourceService(first, first.tree, () => {}, () => {})
  t.after(cache.dispose)
  await cache.select(first.tree.nodes[0])
  assert.equal(planRepository(second, cache.list()).hits, 0)
  assert.equal(cache.read({ ...cache.list()[0], repositoryId: second.tree.repositoryId }), undefined)
})
