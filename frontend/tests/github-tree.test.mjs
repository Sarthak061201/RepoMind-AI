import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { getTree, getRepository } from '../src/services/github/githubClient.ts'
import { createTreeService } from '../src/services/github/repositoryTreeService.ts'
import { buildFileTree, treePage, visibleNodes } from '../src/utils/buildFileTree.ts'
import { fileType } from '../src/utils/fileType.ts'

const { Response, AbortController } = globalThis
const repo = { id: 1, name: 'Demo', owner: 'Org', url: 'https://github.com/Org/Demo',
  fullName: 'Org/Demo', defaultBranch: 'release/next' }
const sha = 'a'.repeat(40)
const file = (path, size) => ({ path, sha, type: 'blob', mode: '100644', size })
const dir = path => ({ path, sha, type: 'tree', mode: '040000' })
const data = (tree = [], truncated = false) => ({ tree, sha, truncated })
const build = (entries, truncated, limit) => buildFileTree(data(entries, truncated), repo, new AbortController().signal, limit)
const paths = rows => rows.map(node => node.path)

function setup(t, respond = () => Response.json(data([file('one')])), timeout) {
  const fetch = t.mock.method(globalThis, 'fetch', respond)
  const states = []
  const service = createTreeService(state => states.push(state), timeout)
  t.after(service.stop)
  return { ...service, last: () => states.at(-1), calls: () => fetch.mock.calls }
}

test('one recursive request uses encoded metadata branch, returns tree SHA only', async t => {
  const s = setup(t)
  await s.load(repo)
  assert.equal(s.calls().length, 1)
  const [url, options] = s.calls()[0].arguments
  assert.equal(url, 'https://api.github.com/repos/Org/Demo/git/trees/release%2Fnext?recursive=1')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.redirect, 'error')
  assert.equal(s.last().tree.treeSha, sha)
  assert.equal(s.last().tree.commitSha, null)
  assert.equal(s.last().tree.totalFiles, 1)
})

test('missing branches, traversal and invalid repository URLs never reach fetch', async t => {
  const s = setup(t)
  for (const branch of [null, '', '..', '../secret', 'a?x', 'a//b']) {
    await s.load({ ...repo, defaultBranch: branch })
    assert.equal(s.last().error.code, 'branch')
  }
  await s.load({ ...repo, url: 'https://evil.example/user/project' })
  assert.equal(s.last().error.code, 'invalid')
  assert.equal(s.calls().length, 0)
})

test('unordered hierarchy merges inferred parents, sorts directories first and preserves Unicode', async () => {
  const tree = await build([file('z/库/B.tsx', 6), file('a.md', 2), dir('z'), file('z/库/a.tsx', 0), dir('A')])
  assert.deepEqual(paths(tree.nodes), ['A', 'z', 'z/库', 'z/库/a.tsx', 'z/库/B.tsx', 'a.md'])
  assert.equal(tree.rootNodes[1].sha, sha)
  assert.equal(tree.nodes[2].sha, null)
  assert.equal(tree.nodes[3].parentPath, 'z/库')
  assert.equal(tree.totalDirectories, 3)
  assert.equal(tree.maxDirectoryDepth, 2)
  assert.equal(tree.totalKnownBytes, 8)
  assert.deepEqual(tree.extensions, [['tsx', 2], ['md', 1]])
  assert.equal(tree.partial, false)
})

test('symlinks and submodules remain leaves outside regular file counts and size', async () => {
  const tree = await build([{ ...file('link', 13), mode: '120000' },
    { ...dir('module'), type: 'commit', mode: '160000' }, file('module/child'), file('link/x'),
    file('large', 60000000), file('unknown')])
  assert.deepEqual([tree.symlinks, tree.submodules, tree.totalFiles, tree.unknownSizeFiles], [1, 1, 2, 1])
  assert.equal(tree.totalKnownBytes, 60000000)
  assert.equal(tree.skippedEntries, 2)
})

test('unsafe paths, duplicates, conflicting entries and unknown modes produce partial results', async () => {
  const bad = ['', '/abs', 'x//y', 'x/./y', '../out', 'x/../z', 'C:/win', 'a\\b', 'bad\0', 'a\u202eb']
  const entries = [...bad.map(path => file(path)), null, { ...file('foo'), mode: '999999' },
    file('__proto__/constructor'), dir('__proto__'), file('__proto__'), file('__proto__/constructor')]
  const tree = await build(entries)
  assert.deepEqual(paths(tree.nodes), ['__proto__', '__proto__/constructor'])
  assert.equal(tree.skippedEntries, bad.length + 4)
  assert.ok(tree.partial && !tree.localLimit && !tree.truncated)
})

test('empty branch and GitHub truncation are distinct', async () => {
  assert.equal((await build([])).partial, false)
  const tree = await build([file('a')], true)
  assert.ok(tree.partial && tree.truncated && !tree.localLimit)
  assert.equal(tree.skippedEntries, 0)
  assert.equal(tree.totalFiles, 1)
})

test('file and depth limits retain usable paths without orphan folders', async () => {
  const tree = await build([file('x/'.repeat(63) + 'a'), file('y/'.repeat(64) + 'z'), file('foo/bar')], false, 1)
  assert.equal(tree.totalFiles, 1)
  assert.equal(tree.totalDirectories, 63)
  assert.equal(tree.skippedEntries, 2)
  assert.ok(tree.partial && tree.localLimit && !tree.truncated)
})

test('large input respects entry and rendering bounds', async () => {
  const tree = await build(Array.from({ length: 4100 }, (_, i) => dir('d' + i)))
  assert.equal(tree.nodes.length, 4000)
  assert.equal(tree.skippedEntries, 100)
  assert.equal(treePage(tree.nodes, 0).length, 100)
  assert.equal(treePage(tree.nodes, 39).at(-1).name, 'd3999')
})

test('path budgets bound a single oversized path and cumulative retained memory', async () => {
  const entries = [file('x'.repeat(4097)), ...Array.from({ length: 1001 }, (_, i) => file('a'.repeat(1000) + i))]
  const tree = await build(entries)
  assert.ok(tree.localLimit && tree.partial)
  assert.ok(tree.nodes.reduce((sum, node) => sum + node.path.length, 0) <= 1000000)
  assert.equal(tree.skippedEntries + tree.totalFiles, entries.length)
})

test('extension inference preserves hidden names and handles unknowns', () => {
  for (const [name, expected] of [['README', 'Unknown'], ['.gitignore', 'Git configuration'],
    ['Dockerfile', 'Dockerfile'], ['Makefile', 'Makefile'], ['a.CPP', 'C++'], ['test.d.ts', 'TypeScript'],
    ['code.ps1', 'PowerShell'], ['file.zzz', 'Unknown']]) assert.equal(fileType(name).inferredType, expected)
  assert.equal(fileType('.env').extension, null)
})

test('literal local search reveals matching ancestry and restores previous expansion', async () => {
  const { nodes } = await build([file('src/ui/[Main].TSX'), file('src/a.js'), file('docs/readme.md')])
  const expanded = new Set(['docs'])
  for (const term of ['[main]', 'ui', 'SRC/UI/', '.tsx']) {
    assert.deepEqual(paths(visibleNodes(nodes, expanded, term)), ['src', 'src/ui', 'src/ui/[Main].TSX'])
  }
  assert.deepEqual(visibleNodes(nodes, expanded, '.*'), [])
  assert.deepEqual(paths(visibleNodes(nodes, expanded, '')), ['docs', 'docs/readme.md', 'src'])
})

for (const [status, code] of [[403, 'forbidden'], [404, 'missingTree'], [422, 'branch'], [409, 'empty'], [500, 'server']]) {
  test('sanitized HTTP ' + status + ' errors are retryable and uncached', async t => {
    const s = setup(t, () => new Response('secret', { status }))
    await s.load(repo)
    assert.equal(s.last().error.code, code)
    assert.doesNotMatch(s.last().error.message, /secret/)
    await s.load(repo)
    assert.equal(s.calls().length, 2)
  })
}

test('malformed envelopes and invalid JSON fail safely', async t => {
  let response
  const s = setup(t, () => response)
  for (response of [new Response('{'), Response.json({}), Response.json(data(null)), Response.json(data([], 'no')),
    Response.json({ ...data(), sha: 'bad' })]) {
    await s.load(repo)
    assert.equal(s.last().error.code, 'invalid')
  }
})

test('oversized streamed response cancels its reader before JSON parsing', async t => {
  let cancelled = false
  const s = setup(t, () => new Response(new globalThis.ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(1024 ** 2)) },
    cancel() { cancelled = true },
  })))
  await s.load(repo)
  assert.equal(s.last().error.code, 'oversized')
  assert.ok(cancelled)
})

test('repository switch aborts obsolete work and ignores late responses and duplicates', async t => {
  const pending = Promise.withResolvers()
  const s = setup(t, url => url.includes('/Demo/') ? pending.promise : Response.json(data([file('new')])))
  const old = s.load(repo)
  await s.load(repo)
  assert.equal(s.calls().length, 1)
  await s.load({ ...repo, id: 2, name: 'Other', fullName: 'Org/Other', url: 'github.com/Org/Other' })
  assert.ok(s.calls()[0].arguments[1].signal.aborted)
  pending.resolve(Response.json(data([file('old')])))
  await old
  assert.deepEqual(paths(s.last().tree.nodes), ['new'])
})

for (const action of ['cancel', 'reset', 'stop', 'timeout']) {
  test(action + ' stops active work without publishing a late tree', async t => {
    const pending = Promise.withResolvers()
    const s = setup(t, () => pending.promise, 5)
    const loading = s.load(repo)
    if (action === 'timeout') await wait(15)
    else s[action]()
    pending.resolve(Response.json(data()))
    await loading
    assert.ok(s.calls()[0].arguments[1].signal.aborted)
    assert.equal(s.last().tree, undefined)
    if (action === 'timeout') assert.equal(s.last().error.code, 'timeout')
    else assert.equal(s.last().status, { cancel: 'cancelled', reset: 'idle', stop: 'loading' }[action])
  })
}

test('branch cache hits, refresh, expiry, FIFO eviction and clearing', async t => {
  const s = setup(t)
  await s.load(repo)
  s.reset()
  await s.load(repo)
  assert.equal(s.last().cached, true)
  assert.equal(s.calls().length, 1)
  await s.load(repo, true)
  assert.equal(s.calls().length, 2)
  const later = Date.parse(s.last().tree.fetchedAt) + 120000
  const clock = t.mock.method(Date, 'now', () => later)
  await s.load(repo)
  assert.equal(s.calls().length, 3)
  clock.mock.restore()
  for (const branch of ['b', 'c', 'd']) await s.load({ ...repo, defaultBranch: branch })
  await s.load(repo)
  assert.equal(s.calls().length, 7)
  s.reset(true)
  await s.load(repo)
  assert.equal(s.calls().length, 8)
})

test('aggregate node budget evicts a tree before the three-tree limit', async t => {
  const entries = Array.from({ length: 3100 }, (_, i) => dir('d' + i))
  const s = setup(t, () => Response.json(data(entries)))
  await s.load(repo)
  await s.load({ ...repo, defaultBranch: 'other' })
  await s.load(repo)
  assert.equal(s.calls().length, 3)
})

test('network failure on refresh preserves visible tree', async t => {
  let offline = false
  const s = setup(t, () => {
    if (offline) throw Error('secret')
    return Response.json(data())
  })
  await s.load(repo)
  const tree = s.last().tree
  offline = true
  await s.load(repo, true)
  assert.equal(s.last().error.code, 'network')
  assert.equal(s.last().tree, tree)
})

test('metadata and tree requests share quota delays in both directions', async t => {
  let now = 100000
  t.mock.method(Date, 'now', () => now)
  const s = setup(t, () => new Response('', { status: 429, headers: { 'Retry-After': '30' } }))
  const signal = new AbortController().signal
  await s.load(repo)
  assert.equal(s.last().error.retryAt, 130000)
  await assert.rejects(getRepository(repo.url, signal), { code: 'limited' })
  assert.equal(s.calls().length, 1)
  now += 30000
  await assert.rejects(getRepository(repo.url, signal), { code: 'limited' })
  await assert.rejects(getTree(repo.url, 'prod', signal), { code: 'limited' })
  assert.equal(s.calls().length, 2)
})
