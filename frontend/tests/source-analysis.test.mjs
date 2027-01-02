import test from 'node:test'
import assert from 'node:assert/strict'
import { languageFor } from '../src/services/analysis/parsing/languageRegistry.ts'
import { measure, percentages } from '../src/services/analysis/sourceStatistics.ts'
import { analysisQueue } from '../src/services/analysis/analysisQueue.ts'
import { createAnalysisController } from '../src/services/analysis/analysisController.ts'
import { validRequest, validReply } from '../src/workers/workerProtocol.ts'

for (const [name, text, expected] of [
  ['empty', '', [0, 0, 0, 0, 0, 0, 0]],
  ['one line', 'abc', [3, 1, 1, 0, 3, 3, 3]],
  ['trailing LF', 'abc\n', [4, 1, 1, 0, 4, 3, 3]],
  ['CRLF, CR and whitespace', 'a\r\n \t\r\n\rbc', [10, 4, 2, 2, 10, 2, 1.25]],
  ['Unicode code points', '🧪é\n\n', [8, 2, 1, 1, 4, 2, 1]],
  ['maximum default line', 'a'.repeat(524288), [524288, 1, 1, 0, 524288, 524288, 524288]],
]) test('source statistics for ' + name, () => {
  const [sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine, averageLine] = expected
  assert.deepEqual(measure(text), { sizeBytes, totalLines, nonEmptyLines, blankLines, characters, longestLine, averageLine })
})

const paths = ['README', 'web.ts', 'app.py', 'other.ts']
const tree = { repositoryId: 7, treeSha: 'a'.repeat(40), partial: false,
  nodes: paths.map(path => ({ path, name: path, size: 3, type: 'file', mode: '100644', sha: 'b'.repeat(40) })) }
const refs = paths.map((path, i) => ({
  path, blobSha: 'b'.repeat(40), sizeBytes: 3, extension: i ? path.split('.')[1] : null,
  inferredLanguage: ['Text', 'TypeScript', 'Python', 'TypeScript'][i],
}))

function fixture(t, entries = refs) {
  const workers = []
  const cache = { list: () => entries, read: () => 'abc' }
  const controller = createAnalysisController(() => {
    const worker = {
      requests: [],
      postMessage(message) {
        assert.ok(validRequest(message))
        this.requests.push(message)
      },
      terminate() { this.terminated = true },
      reply(changes = {}) {
        const { jobId, repositoryId, treeSha, blobSha, path, content } = this.requests.at(-1)
        const language = languageFor(changes.path ?? path)
        const parsing = language ? { status: 'failed', language, reason: 'grammar' } : { status: 'unsupported' }
        const payload = changes.type === 'FILE_FAILED' ? {} : { metrics: measure(content), parsing,
          symbols: { status: language ? 'skipped' : 'unsupported' } }
        this.onmessage({ data: { jobId, repositoryId, treeSha, blobSha, path,
          type: 'FILE_COMPLETED', ...payload, ...changes } })
      },
    }
    workers.push(worker)
    return worker
  })
  t.after(controller.clear)
  return { ...controller, cache, workers, run: (snapshot = tree) => controller.start(snapshot, cache) }
}

test('queue bounds unique paths in insertion order and an empty run allocates nothing', t => {
  const f = fixture(t, [])
  f.run()
  assert.equal(f.workers.length, 0)
  assert.deepEqual(analysisQueue([refs[2], refs[0], refs[2]]), [refs[2], refs[0]])
  assert.equal(analysisQueue(Array.from({ length: 50 }, (_, i) => ({ path: String(i), sizeBytes: 1 }))).length, 30)
})

test('one worker and one outstanding file, immutable membership, stale and duplicate replies ignored', t => {
  const entries = [refs[0], refs[1], refs[0]]
  const f = fixture(t, entries)
  f.run()
  entries.push(refs[2])
  f.run()
  assert.equal(f.workers.length, 1)
  const w = f.workers[0]
  for (const change of [{ jobId: 9 }, { repositoryId: 8 }, { blobSha: 'd'.repeat(40) }, { treeSha: 'f'.repeat(40) }]) w.reply(change)
  assert.equal(w.requests.length, 1)
  w.reply()
  w.reply({ path: paths[0] })
  assert.equal(f.snapshot().processedFiles, 1)
  w.reply()
  assert.deepEqual(w.requests.map(r => r.path), paths.slice(0, 2))
  assert.equal(f.snapshot().coverage, 50)
  assert.equal(f.snapshot().progress, 100)
  assert.equal(w.terminated, true)
  assert.equal(w.onmessage, null)
})

test('eviction and individual failure advance progress without adding coverage', t => {
  const f = fixture(t)
  f.run()
  f.cache.read = ref => ref.path === paths[1] ? undefined : 'abc'
  const w = f.workers[0]
  w.reply()
  assert.equal(f.snapshot().progress, 50)
  w.reply({ type: 'FILE_FAILED' })
  w.reply()
  assert.deepEqual(f.snapshot().warnings.map(m => m.code), ['cache-miss', 'file'])
  assert.equal(f.snapshot().progress, 100)
  assert.equal(f.snapshot().coverage, 50)
  assert.equal(f.snapshot().totalLines, 2)
})

for (const partial of [false, true]) test('all known files processed, tree partial = ' + partial, t => {
  const f = fixture(t)
  f.run({ ...tree, partial })
  for (const path of paths) {
    assert.equal(f.snapshot().currentPath, path)
    f.workers[0].reply()
  }
  const result = f.snapshot()
  assert.equal(result.partial, partial)
  assert.equal(result.coverage, 100)
  assert.equal(result.totalProcessedBytes, 12)
  assert.equal(result.nonEmptyLines, 4)
  assert.equal(result.languageDistribution.TypeScript, 2)
  assert.equal(result.extensionDistribution['(none)'], 1)
  assert.equal(result.largestProcessedFile.path, 'README')
  assert.ok(!JSON.stringify(result).includes('abc'))
})

test('zero denominators stay finite and unknown messages fail closed', () => {
  assert.deepEqual(percentages(0, 0, 0, 0, 0), { progress: 0, coverage: 0 })
  assert.equal(validRequest(null), false)
  assert.equal(validReply({ type: 'FILE_COMPLETED' }), false)
  assert.equal(validRequest({ ...tree, path: 'x', jobId: 1, type: 'EXECUTE', content: 'abc' }), false)
})

test('cancellation terminates immediately, ignores late responses and permits restart', t => {
  const f = fixture(t, refs.slice(0, 1))
  f.run()
  const late = f.workers[0].onmessage
  f.cancel()
  assert.equal(f.snapshot().status, 'cancelled')
  assert.ok(f.workers[0].terminated)
  f.run()
  late({ data: null })
  f.workers[1].reply()
  assert.equal(f.snapshot().status, 'completed')
  f.clear()
  assert.equal(f.snapshot(), undefined)
})

test('duplicate tree paths do not dilute coverage', t => {
  const f = fixture(t, [refs[0], refs[0]])
  f.run({ ...tree, nodes: [tree.nodes[0], tree.nodes[0]] })
  f.workers[0].reply()
  assert.equal(f.snapshot().eligibleTreeFiles, 1)
  assert.equal(f.snapshot().coverage, 100)
})

test('silent worker termination times out and releases the job', async t => {
  const worker = { postMessage() {}, terminate() { this.terminated = true } }
  const f = createAnalysisController(() => worker, 5)
  t.after(f.clear)
  await new Promise(resolve => {
    const leave = f.subscribe(() => {
      if (f.snapshot()?.status === 'failed') {
        leave()
        resolve()
      }
    })
    f.start(tree, { list: () => refs, read: () => 'abc' })
  })
  assert.ok(worker.terminated)
  assert.equal(f.snapshot().progress, 0)
})

test('timeout preserves completed measurements and a new worker can finish a retry', async t => {
  const workers = []
  const f = createAnalysisController(() => {
    const worker = {
      postMessage({ jobId, repositoryId, treeSha, blobSha, path, content }) {
        if (workers.length === 1 && path === 'web.ts') return
        const parsing = path === 'README' ? { status: 'unsupported' } :
          { status: 'failed', language: 'TypeScript', reason: 'grammar' }
        Promise.resolve().then(() => this.onmessage({ data: {
          type: 'FILE_COMPLETED', jobId, repositoryId, treeSha, path, blobSha, parsing, metrics: measure(content),
          symbols: { status: path === 'README' ? 'unsupported' : 'skipped' },
        } }))
      },
      terminate() { this.terminated = true },
    }
    workers.push(worker)
    return worker
  }, 15)
  t.after(f.clear)
  const run = () => new Promise(resolve => {
    const leave = f.subscribe(() => {
      if (f.snapshot().status === 'statistics') return
      leave()
      resolve(f.snapshot())
    })
    f.start(tree, { list: () => refs.slice(0, 2), read: () => 'abc' })
  })
  const failed = await run()
  assert.equal(failed.status, 'failed')
  assert.equal(failed.processedFiles, 1)
  assert.equal(failed.warnings[0].filePath, 'web.ts')
  assert.ok(workers[0].terminated)
  const retried = await run()
  assert.equal(retried.status, 'completed')
  assert.equal(retried.processedFiles, 2)
  assert.equal(retried.syntax.failed, 1)
  assert.equal(workers.length, 2)
})

test('worker construction exceptions are sanitized', () => {
  const f = createAnalysisController(() => { throw Error('private payload') })
  f.start(tree, { list: () => refs })
  assert.equal(f.snapshot().status, 'failed')
  assert.ok(!JSON.stringify(f.snapshot()).includes('private payload'))
})

for (const reason of ['malformed', 'runtime', 'messageerror']) test('worker failure retains previous results on ' + reason, t => {
  const f = fixture(t)
  f.run()
  const w = f.workers[0]
  w.reply()
  if (reason === 'malformed') w.reply({ metrics: { ...measure('abc'), content: 'secret' } })
  if (reason === 'runtime') w.onerror({ preventDefault() {} })
  if (reason === 'messageerror') w.onmessageerror()
  assert.equal(f.snapshot().status, 'failed')
  assert.equal(f.snapshot().processedFiles, 1)
  assert.ok(w.terminated)
})

test('real worker entry treats scripts as text and emits only measurements and syntax metadata', async t => {
  const messages = []
  globalThis.self = { postMessage: data => messages.push(data) }
  t.after(() => { delete globalThis.self })
  await import('../src/workers/analysis.worker.ts')
  const content = 'self.executed = true'
  await globalThis.self.onmessage({ data: { type: 'PROCESS_FILE', jobId: 1, repositoryId: 7, treeSha: 'a'.repeat(40), blobSha: 'b'.repeat(40), path: 'file.js', content, last: true } })
  await globalThis.self.onmessage({ data: { type: 'invalid', content } })
  assert.equal(globalThis.self.executed, undefined)
  assert.ok(validReply(messages[0]))
  assert.deepEqual(messages[1], { type: 'ERROR' })
  assert.ok(!JSON.stringify(messages).includes(content))
})
