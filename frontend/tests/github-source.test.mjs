import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { fileEligibility, sourceLimit, summarizeEligibility } from '../src/utils/fileEligibility.ts'
import { createSourceService } from '../src/services/github/sourceService.ts'
import { getBlob, getRepository, getTree } from '../src/services/github/githubClient.ts'

const { Response, AbortController, TextEncoder, ReadableStream } = globalThis
const repo = { id: 7, name: 'Demo', owner: 'Org', url: 'https://github.com/Org/Demo',
  private: false, visibility: 'public', defaultBranch: 'release' }
const sha = 'a'.repeat(40)
const file = (path, size = 3) => ({ path, name: path.split('/').at(-1), type: 'file', mode: '100644', sha, size })
const snapshot = nodes => ({ repositoryId: 7, repositoryName: 'Demo', owner: 'Org', branch: 'release', treeSha: 'b'.repeat(40), nodes })
const signal = new AbortController().signal

for (const [category, examples] of Object.entries({
  source: 'x.py x.pyi x.js x.jsx x.cjs x.mjs x.ts x.tsx x.mts x.cts x.java x.cpp x.cs x.go x.rs x.vue x.svelte x.r x.scss x.lua x.dart x.ps1 x.swift x.kt x.rb x.php buildTools/a.js vendorish/b.ts',
  documentation: 'a.md a.mdx a.txt a.rst README LICENSE',
  configuration: '.gitignore .editorconfig Dockerfile Makefile package.json tsconfig.json requirements.txt pyproject.toml a.yaml a.yml a.ini a.xml',
  unsupported: 'test.unknown .hidden file',
  sensitive: '.ENV .env.TEST config/credentials.json SECRETS.YAML secrets.json id_rsa .npmrc .netrc id_ed25519 service-account.json a.PEM x.key x.p12 a.jks .env.local/a.ts node_modules/.ENV.json',
  dependency: 'src/VENDOR/foo.py a/node_modules/b.js package-lock.json pnpm-lock.yaml Cargo.lock venv/a.py',
  generated: 'build/a.py a/.next/b.ts a.generated.ts x.min.css x.bundle.js x.map .git/config .vscode/settings.json',
  binary: 'img.JPG font.woff2 model.onnx data.sqlite3 foo.pkl image.png cat.pdf a.rar x.exe x.pyc',
  invalid: '/abs.js ../a.ts a//b.py x/./y.js C:/test.js a\\b.ts',
})) {
  test('classification and network eligibility for ' + category, () => {
    for (const path of examples.split(' ')) {
      const result = fileEligibility(file(path))
      assert.equal(result.category, category, path)
      assert.equal(result.eligible, ['source', 'documentation', 'configuration'].includes(category))
    }
  })
}

test('sensitive rules win over size, dependencies and permitted extensions; summary counts once', () => {
  const tree = snapshot([file('vendor/.env.py', sourceLimit + 1), file('x.ts'), file('x.tsx', null), file('x.txt', sourceLimit + 1), file('x.dat')])
  assert.deepEqual(summarizeEligibility(tree), { sensitive: 1, eligible: 1, invalid: 1, oversized: 1, unsupported: 1, dependency: 0, generated: 0, binary: 0 })
})

function setup(t, nodes, respond = () => new Response('abc'), options, details = repo, tree = snapshot(nodes)) {
  const fetch = t.mock.method(globalThis, 'fetch', respond)
  let state, quota
  const service = createSourceService(details, tree, next => { state = next }, next => { quota = next }, options)
  t.after(service.dispose)
  return { ...service, state: () => state, quota: () => quota, calls: () => fetch.mock.calls }
}

test('analysis reads do not renew cache entries, expose mutable metadata or fetch missing text', async t => {
  const node = file('app.js', 3)
  const s = setup(t, [node])
  await s.select(node)
  const [ref] = s.list()
  assert.equal('content' in ref, false)
  assert.equal(s.read(ref), 'abc')
  assert.equal(s.read({ ...ref, path: 'wrong' }), undefined)
  t.mock.method(Date, 'now', () => Date.parse(ref.fetchedAt) + 300001)
  assert.equal(s.read(ref), undefined)
  assert.deepEqual(s.list(), [])
  assert.equal(s.state().status, 'expired')
  assert.equal(s.calls().length, 1)
})

test('blocked entries, malformed sizes, links, submodules and foreign nodes never issue requests', async t => {
  const nodes = [file('a.ts', null), file('a.py', -1), file('a.txt', sourceLimit + 1), file('a.txt', 1.5),
    file('.env'), file('key.pem'), file('x.zip'), { ...file('a.py'), mode: '120000' }, { ...file('a.py'), sha: '../bad' },
    { ...file('link'), type: 'symlink' }, { ...file('sub'), type: 'submodule' }]
  const s = setup(t, nodes)
  for (const node of [...nodes, file('elsewhere.py')]) {
    await s.select(node)
    assert.equal(s.state().status, 'blocked')
  }
  const good = file('a.py')
  const tree = snapshot([good])
  for (const change of [{ id: 8 }, { private: true }, { url: 'https://evil.example/Org/Demo' }, { defaultBranch: 'other' }]) {
    await assert.rejects(getBlob({ ...repo, ...change }, tree, good, signal), { code: 'invalid' })
  }
  await assert.rejects(getBlob(repo, tree, { ...good }, signal), { code: 'invalid' })
  assert.equal(s.calls().length, 0)
})

test('raw blob request pins the tree entry and preserves UTF-8 across chunk boundaries', async t => {
  const text = '  hello\r\n\t世界 🌍\n'
  const data = new TextEncoder().encode(text)
  const node = file('src/main.py', data.length)
  const s = setup(t, [node], () => new Response(new ReadableStream({ start(controller) {
    for (const byte of data) controller.enqueue(Uint8Array.of(byte))
    controller.close()
  } }), { headers: { 'X-RateLimit-Remaining': '33' } }))
  await s.select(node)
  const [url, options] = s.calls()[0].arguments
  assert.equal(url, 'https://api.github.com/repos/Org/Demo/git/blobs/' + sha)
  assert.equal(options.headers.Accept, 'application/vnd.github.raw+json')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.cache, 'no-store')
  assert.equal(options.redirect, 'error')
  assert.equal(s.quota().remaining, 33)
  const result = s.state().file
  assert.equal(result.content, text)
  assert.equal(result.lineCount, 2)
  assert.equal(result.sizeBytes, data.length)
  assert.equal(result.blobSha, sha)
  assert.equal(result.treeSha, 'b'.repeat(40))
  assert.equal(result.inferredLanguage, 'Python')
})

test('empty and unterminated files have accurate line counts', async t => {
  const nodes = [file('empty.txt', 0), file('two.md')]
  let empty = true
  const s = setup(t, nodes, () => new Response(empty ? '' : 'a\rb'))
  await s.select(nodes[0])
  assert.equal(s.state().file.lineCount, 0)
  empty = false
  await s.select(nodes[1])
  assert.equal(s.state().file.lineCount, 2)
})

for (const [name, content] of [['binary', 'a\0b'], ['malformed UTF-8', Uint8Array.of(255, 254)],
  ['incomplete UTF-8', Uint8Array.of(0xe2)], ['LFS', 'version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 12\n']]) {
  test(name + ' cannot be displayed or cached', async t => {
    const node = file('x.ts', content.length)
    const s = setup(t, [node], () => new Response(content))
    await s.select(node)
    assert.equal(s.state().status, 'blocked')
    assert.equal(s.state().files, 0)
    assert.equal(s.state().file, undefined)
    await s.select(node)
    assert.equal(s.calls().length, 2)
  })
}

for (const declared of [true, false]) {
  test('excessive ' + (declared ? 'Content-Length' : 'streamed bytes') + ' cancels the reader', async t => {
    let cancelled = false
    const node = file('x.ts', sourceLimit)
    const s = setup(t, [node], () => new Response(new ReadableStream({
      pull(c) { c.enqueue(new Uint8Array(65536)) }, cancel() { cancelled = true },
    }), { headers: { 'Content-Length': String(declared ? sourceLimit + 1 : 1) } }))
    await s.select(node)
    assert.ok(cancelled)
    assert.equal(s.state().status, 'blocked')
    assert.equal(s.state().bytes, 0)
  })
}

test('mismatched payload length fails closed', async t => {
  const node = file('x.js', 10)
  const s = setup(t, [node])
  await s.select(node)
  assert.equal(s.state().error.code, 'sizeMismatch')
  assert.equal(s.state().files, 0)
})

test('rapid selection, deduplication and late completion preserve the newest file', async t => {
  const a = file('a.ts'), b = file('b.ts')
  const pending = Promise.withResolvers()
  let first = true
  const s = setup(t, [a, b], () => first ? pending.promise : new Response('new'))
  const old = s.select(a)
  await s.select(a)
  first = false
  await s.select(b)
  pending.resolve(new Response('old'))
  await old
  assert.equal(s.calls().length, 2)
  assert.ok(s.calls()[0].arguments[1].signal.aborted)
  assert.equal(s.state().file.content, 'new')
  assert.equal(s.state().files, 1)
})

for (const action of ['cancel', 'close', 'dispose', 'timeout']) {
  test(action + ' aborts the request and prevents late publication', async t => {
    const node = file('a.ts')
    const pending = Promise.withResolvers()
    const s = setup(t, [node], () => pending.promise, { timeout: 5 })
    const task = s.select(node)
    if (action === 'timeout') await wait(20)
    else s[action]()
    pending.resolve(new Response('abc'))
    await task
    assert.ok(s.calls()[0].arguments[1].signal.aborted)
    assert.equal(s.state().files, 0)
    if (action === 'timeout') assert.equal(s.state().error.code, 'timeout')
    else assert.equal(s.state().status, { cancel: 'cancelled', close: 'idle', dispose: 'loading' }[action])
  })
}

for (const options of [{ maxFiles: 2 }, { maxBytes: 6 }]) {
  test('LRU promotion and eviction at ' + Object.keys(options)[0], async t => {
    const a = file('a.js'), b = file('b.js'), c = file('c.js')
    const s = setup(t, [a, b, c], undefined, options)
    for (const node of [a, b, a, c, a]) await s.select(node)
    assert.ok(s.state().cached)
    assert.equal(s.calls().length, 3)
    assert.equal(s.state().bytes, 6)
    await s.select(b)
    assert.equal(s.calls().length, 4)
  })
}

test('expiry and cleanup release cached content, close permits reopening', async t => {
  const node = file('x.txt')
  const s = setup(t, [node], undefined, { lifetime: 30 })
  await s.select(node)
  s.close()
  await s.select(node)
  assert.equal(s.calls().length, 1)
  await wait(55)
  assert.equal(s.state().files, 0)
  await s.select(node)
  s.dispose()
  await s.select(node)
  assert.equal(s.calls().length, 3)
})

test('separate repositories and tree revisions cannot reuse a same-path cache entry', async t => {
  const node = file('x.py')
  let requests = 0
  t.mock.method(globalThis, 'fetch', () => new Response('v0' + ++requests))
  for (const [id, revision] of [[7, 'a'], [8, 'a'], [8, 'b']]) {
    let state
    const s = createSourceService({ ...repo, id }, { ...snapshot([node]), repositoryId: id, treeSha: revision.repeat(40) },
      next => { state = next }, () => {})
    t.after(s.dispose)
    await s.select(node)
    assert.equal(state.file.content, 'v0' + requests)
  }
  assert.equal(requests, 3)
})

for (const [status, code] of [[403, 'forbidden'], [404, 'missingBlob'], [0, 'network']]) {
  test(code + ' errors are sanitized and excluded from cache', async t => {
    const node = file('x.py')
    const s = setup(t, [node], () => {
      if (!status) throw Error('secret')
      return new Response('secret', { status })
    })
    await s.select(node)
    assert.equal(s.state().error.code, code)
    assert.doesNotMatch(s.state().error.message, /secret/)
    await s.select(node)
    assert.equal(s.calls().length, 2)
  })
}

test('blob throttling blocks metadata, tree and blob retries together', async t => {
  t.mock.method(Date, 'now', () => 100000)
  const node = file('x.py')
  const s = setup(t, [node], () => new Response('', { status: 429, headers: { 'Retry-After': '10' } }))
  await s.select(node)
  assert.equal(s.state().error.code, 'limited')
  await assert.rejects(getRepository(repo.url, signal), { code: 'limited' })
  await assert.rejects(getTree(repo.url, repo.defaultBranch, signal), { code: 'limited' })
  await s.select(node)
  assert.equal(s.calls().length, 1)
})

test('React renders scripts, HTML and Markdown as inert preformatted text', async t => {
  const { createServer } = await import('vite')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { SourcePreview } = await server.ssrLoadModule('/src/features/repository/SourcePreview.tsx')
  const content = '<script>throw 1</script><img src="https://example.invalid/x">\n![remote](https://example.invalid/img)'
  const node = file('example.html', content.length)
  const state = { status: 'success', node, file: { ...node, content, lineCount: 2, sizeBytes: content.length } }
  const markup = renderToStaticMarkup(createElement(SourcePreview, { state }))
  assert.match(markup, /<pre[^>]*>&lt;script&gt;/)
  assert.match(markup, /!\[remote\]/)
  assert.doesNotMatch(markup, /<(script|img|a)\b/i)
})

test('opening and clearing a file uses only the blob request and no persistent storage', async t => {
  const accesses = []
  for (const key of ['localStorage', 'sessionStorage', 'indexedDB', 'document']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, get() {
      accesses.push(key)
      return undefined
    } })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }
  const content = '![external](https://example.invalid/image)'
  const node = file('readme.md', content.length)
  const s = setup(t, [node], () => new Response(content))
  await s.select(node)
  assert.equal(s.state().file.content, content)
  s.close()
  s.dispose()
  assert.deepEqual(accesses, [])
  assert.equal(s.calls().length, 1)
})
