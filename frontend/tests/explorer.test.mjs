import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { measure } from '../src/services/analysis/sourceStatistics.ts'
import { createWorkspace, tabLabel } from '../src/workspace/workspace.ts'
import { editorLanguage, loadLanguage } from '../src/features/explorer/languages.ts'
import { readEditorSettings, saveEditorSettings, resetPreferences, editorDefaults } from '../src/preferences.ts'

const { Response } = globalThis
const date = '2025-01-01T00:00:00Z'
const paths = ['web/index.ts', 'api/index.ts', '.env.local', 'a.png', 'vendor/file.ts',
  ...Array.from({ length: 10 }, (_, i) => 'src/f' + i + '.py')]

async function setup(t) {
  const workspace = createWorkspace()
  const { snapshot, metadata, trees } = workspace
  t.after(workspace.dispose)
  const fixture = { revision: 'a', pending: null }
  const fetch = t.mock.method(globalThis, 'fetch', url => {
    if (url.includes('/git/blobs/')) return fixture.pending ?? new Response('abc')
    if (url.includes('/git/trees/')) return Response.json({
      tree: paths.map((path, i) => ({ path, sha: i.toString(16).repeat(40), mode: '100644', type: 'blob', size: 3 })),
      sha: fixture.revision.repeat(40), truncated: false,
    })
    const name = url.split('/').at(-1)
    return Response.json({
      id: name === 'demo' ? 7 : 8, name, owner: { login: 'org', html_url: 'https://github.com/org' },
      full_name: 'org/' + name, html_url: 'https://github.com/org/' + name, private: false, visibility: 'public',
      description: null, language: null, default_branch: 'default', topics: [], license: null, fork: false,
      archived: false, disabled: false, stargazers_count: 0, forks_count: 0, open_issues_count: 0,
      size: 42, created_at: date, updated_at: date, pushed_at: null,
    })
  })
  metadata.load('github.com/org/demo')
  await tick()
  await trees.load(snapshot().metadata.details)
  const files = paths.map(path => snapshot().tree.tree.nodes.find(node => node.path === path))
  return { ...workspace, fixture, files, calls: () => fetch.mock.calls }
}

function installWorker(t) {
  const workers = []
  const original = globalThis.Worker
  globalThis.Worker = class {
    constructor() { workers.push(this) }
    postMessage(message) { this.request = message }
    terminate() { this.terminated = true }
    complete() {
      const { jobId, repositoryId, treeSha, blobSha, path, content } = this.request
      this.onmessage({ data: { jobId, repositoryId, treeSha, blobSha, path, type: 'FILE_COMPLETED', metrics: measure(content),
        symbols: { status: 'skipped' }, parsing: { status: 'failed', language: 'TypeScript', reason: 'runtime' } } })
    }
  }
  t.after(() => {
    if (original) globalThis.Worker = original
    else delete globalThis.Worker
  })
  return workers
}

test('analysis survives navigation and tab closure without fetching, persisting or including blocked paths', async t => {
  const workers = installWorker(t)
  const w = await setup(t)
  const writes = []
  globalThis.localStorage = { setItem: key => writes.push(key) }
  t.after(() => { delete globalThis.localStorage })
  await w.select(w.files[0])
  await w.select(w.files[2])
  const leave = w.analysis.subscribe(() => {})
  w.analyze()
  leave()
  w.close()
  assert.equal(workers[0].request.path, paths[0])
  workers[0].complete()
  assert.equal(w.analysis.snapshot().processedFiles, 1)
  assert.equal(w.analysis.snapshot().status, 'completed')
  assert.equal(w.snapshot().tabs.length, 0)
  w.analysis.clear()
  w.analyze()
  workers[1].complete()
  assert.equal(w.calls().length, 3)
  assert.deepEqual(writes, [])
})

for (const action of ['replacement', 'revision', 'clear', 'dispose']) {
  test('analysis releases worker and snapshot on ' + action, async t => {
    const workers = installWorker(t)
    const w = await setup(t)
    await w.select(w.files[0])
    w.analyze()
    const late = workers[0].onmessage
    if (action === 'replacement') w.metadata.load('github.com/org/another')
    else if (action === 'revision') {
      w.fixture.revision = 'b'
      await w.trees.load(w.snapshot().metadata.details, true)
    } else w[action]()
    late({ data: null })
    assert.equal(workers[0].terminated, true)
    assert.equal(workers[0].onmessage, null)
    assert.equal(w.analysis.snapshot(), undefined)
  })
}

test('route subscriptions preserve the repository, tree, search, folders and cached selection without fetching', async t => {
  const w = await setup(t)
  const leave = w.subscribe(() => {})
  await w.select(w.files[0])
  w.browse({ query: 'index', expanded: new Set(['web']) })
  const loaded = w.snapshot()
  leave()
  w.subscribe(() => {})
  assert.equal(w.snapshot(), loaded)
  assert.equal(loaded.metadata.details.name, 'demo')
  assert.equal(loaded.tree.tree.treeSha, 'a'.repeat(40))
  assert.equal(loaded.source.file.content, 'abc')
  await w.select(w.files[0])
  assert.equal(w.snapshot().source.cached, true)
  assert.equal(w.calls().length, 3)
})

test('tab identity distinguishes same names, deduplicates paths and restores cached neighbors', async t => {
  const w = await setup(t)
  const [a, b] = w.files
  await w.select(a)
  await w.select(b)
  await w.select(a)
  assert.deepEqual(w.snapshot().tabs, [a, b])
  assert.equal(tabLabel(a, w.snapshot().tabs), 'web/index.ts')
  w.remember(a, { anchor: 1, head: 2, top: 4, left: 0 })
  w.close(b)
  assert.equal(w.snapshot().source.node, a)
  assert.equal(tabLabel(a, w.snapshot().tabs), 'index.ts')
  await w.select(b)
  w.close(b)
  assert.equal(w.snapshot().source.node, a)
  assert.equal(w.position(a).head, 2)
  assert.equal(w.calls().length, 4)
  w.close()
  assert.equal(w.snapshot().tabs.length, 0)
  assert.equal(w.snapshot().source.status, 'idle')
  assert.equal(w.position(a), undefined)
})

test('ten tabs require explicit closure before another request, blocked files remain excluded', async t => {
  const w = await setup(t)
  for (const node of w.files.slice(5)) await w.select(node)
  await w.select(w.files[0])
  assert.match(w.snapshot().notice, /Ten files/)
  assert.equal(w.snapshot().tabs.length, 10)
  for (const node of w.files.slice(2, 5)) {
    await w.select(node)
    assert.equal(w.snapshot().source.status, 'blocked')
  }
  assert.equal(w.calls().length, 12)
  w.closeOthers(w.files[5])
  assert.deepEqual(w.snapshot().tabs, [w.files[5]])
  await w.select(w.files[0])
  assert.equal(w.calls().length, 13)
})

test('refresh preserves the same SHA and invalidates tabs, positions and nodes on a changed SHA', async t => {
  const w = await setup(t)
  const node = w.files[0]
  await w.select(node)
  w.remember(node, { anchor: 0, head: 2, top: 0, left: 0 })
  await w.trees.load(w.snapshot().metadata.details, true)
  assert.equal(w.snapshot().source.node, node)
  w.fixture.revision = 'b'
  await w.trees.load(w.snapshot().metadata.details, true)
  assert.equal(w.snapshot().tabs.length, 0)
  assert.equal(w.position(node), undefined)
  await w.select(node)
  assert.equal(w.snapshot().source.files, 0)
  assert.equal(w.calls().length, 5)
})

for (const action of ['clear', 'replace', 'dispose']) {
  test(action + ' cancels outstanding work and drops source references', async t => {
    const w = await setup(t)
    await w.select(w.files[0])
    const late = Promise.withResolvers()
    w.fixture.pending = late.promise
    const job = w.select(w.files[1])
    if (action === 'replace') w.metadata.load('github.com/org/other')
    else w[action]()
    assert.ok(w.calls()[3].arguments[1].signal.aborted)
    late.resolve(new Response('old'))
    await job
    await tick()
    assert.equal(w.snapshot().tree.tree, undefined)
    assert.deepEqual(w.snapshot().tabs, [])
    assert.equal(w.snapshot().source.files, 0)
    assert.equal(w.snapshot().metadata.details?.name, action === 'replace' ? 'other' : undefined)
  })
}

test('expired tab selection requires a separate explicit reload', async t => {
  const w = await setup(t)
  const [a, b] = w.files
  await w.select(a)
  await w.select(b)
  const now = Date.now() + 300001
  const clock = t.mock.method(Date, 'now', () => now)
  await w.select(a, true)
  assert.equal(w.snapshot().source.status, 'expired')
  assert.equal(w.snapshot().source.file, undefined)
  assert.equal(w.calls().length, 4)
  clock.mock.restore()
  await w.select(a)
  assert.equal(w.calls().length, 5)
  assert.equal(w.snapshot().tabs.length, 2)
})

test('reveal clears filtering and expands ancestors without a request', async t => {
  const w = await setup(t)
  w.browse({ query: 'missing' })
  w.reveal('web/index.ts')
  assert.ok(w.snapshot().expanded.has('web'))
  assert.equal(w.snapshot().query, '')
  assert.equal(w.calls().length, 2)
})

test('editor preferences validate ranges and only persist the three display settings', t => {
  const entries = new Map([['unrelated', 'keep']])
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key),
  } })
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'))
  assert.deepEqual(readEditorSettings(), { fontSize: 14, treeWidth: 280, wordWrap: false })
  for (const [fontSize, treeWidth] of [[11, 200], [24, 480]]) {
    const values = { fontSize, treeWidth, wordWrap: true }
    saveEditorSettings({ ...values, file: 'private' })
    assert.deepEqual(readEditorSettings(), values)
    assert.equal(entries.size, 4)
  }
  for (const [fontSize, treeWidth] of [[10, 199], [25, 481], ['bad', '2e2']]) {
    saveEditorSettings({ fontSize, treeWidth, wordWrap: 'yes' })
    assert.deepEqual(readEditorSettings(), editorDefaults)
  }
  resetPreferences()
  assert.deepEqual([...entries], [['unrelated', 'keep']])
})

test('editor settings are safe with blocked storage', t => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('blocked') } })
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'))
  assert.deepEqual(readEditorSettings(), editorDefaults)
  assert.equal(saveEditorSettings(editorDefaults), false)
  assert.equal(resetPreferences(), false)
})

test('language selection loads the intended modular grammar and falls back for unknown or costly input', async () => {
  for (const [suffix, language] of Object.entries({ js: 'JavaScript', jsx: 'JSX', ts: 'TypeScript', tsx: 'TSX',
    py: 'Python', json: 'JSON', html: 'HTML', css: 'CSS', md: 'Markdown', java: 'Java', c: 'C', cpp: 'C++' })) {
    assert.equal(editorLanguage('a.' + suffix, 'short'), language)
    assert.ok((await loadLanguage(language)).language.parser)
  }
  assert.equal(editorLanguage('a.unknown', 'hello'), null)
  assert.equal(editorLanguage('a.js', 'a'.repeat(9000)), null)
  assert.equal(editorLanguage('a.py', 'a\n'.repeat(110000)), null)
})
