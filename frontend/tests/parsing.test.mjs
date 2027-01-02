import { URL } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { Language, Parser } from 'web-tree-sitter'
import { createParserManager } from '../src/services/analysis/parsing/parserManager.ts'
import { inspectTree } from '../src/services/analysis/parsing/syntaxSummary.ts'
import { languageFor, matchingSyntax, parsingSummary, supportedCount } from '../src/services/analysis/parsing/languageRegistry.ts'
import { measure } from '../src/services/analysis/sourceStatistics.ts'
import { validReply, validRequest } from '../src/workers/workerProtocol.ts'
import { sourceLimit } from '../src/utils/fileEligibility.ts'
import { limits } from '../src/types/parsing.ts'

const manager = createParserManager()
test.after(manager.dispose)
const identity = { blobSha: 'd'.repeat(40), jobId: 1, repositoryId: 8, treeSha: 'c'.repeat(40) }

test('grammar registry covers interfaces, module extensions, JSX and case, keeping TSX separate', () => {
  for (const [language, suffixes] of Object.entries({
    Python: ['py', 'PYI'], JavaScript: ['js', 'jsx', 'MJS', 'cjs'],
    TypeScript: ['ts', 'mts', 'CTS'], TSX: ['tsx'],
  })) for (const suffix of suffixes) assert.equal(languageFor('dir.x/file.' + suffix), language)
  for (const path of ['README', 'example.rs', 'foo.py.txt', 'file.md', '.tsx', 'file.pyw']) {
    assert.equal(languageFor(path), undefined)
  }
})

const samples = [
  ['demo.py', 'def example(x):\n    return x + 2\n', 'module', 'function_definition'],
  ['demo.jsx', 'const view = <div>Hello</div>', 'program', 'jsx_element'],
  ['demo.ts', 'interface Sample { value: number }', 'program', 'interface_declaration'],
  ['demo.tsx', 'const view: JSX.Element = <main />', 'program', 'jsx_self_closing_element'],
]
for (const [path, source, root, expected] of samples) {
  test('real grammar produces bounded named nodes for ' + path, async () => {
    const parsing = await manager.parse(languageFor(path), source)
    assert.equal(parsing.status, 'parsed')
    assert.equal(parsing.root, root)
    assert.ok(parsing.visited > parsing.named)
    assert.ok(parsing.preview.some(n => n.type === expected))
    assert.ok(validReply({ ...identity, type: 'FILE_COMPLETED', path, metrics: measure(source), parsing, symbols: { status: 'failed' } }))
    assert.ok(!JSON.stringify(parsing).includes(source))
  })
}

test('empty files parse and recovered ERROR and missing nodes have ordered ranges', async () => {
  assert.equal((await manager.parse('Python', '')).visited, 1)
  for (const [source, kind] of [['const x = ;', 'error'], ['if(true){', 'missing']]) {
    const parsing = await manager.parse('JavaScript', source)
    assert.equal(parsing.status, 'parsed-with-errors')
    assert.equal(parsing.diagnostics[0].kind, kind)
    assert.ok(validReply({ ...identity, type: 'FILE_COMPLETED', path: 'a.js', metrics: measure(source), parsing, symbols: { status: 'failed' } }))
  }
  assert.equal((await manager.parse('JavaScript', 'let x = 1')).status, 'parsed')
})

test('UTF-16 ranges agree with CodeMirror after astral, multibyte, CRLF and CR text', async () => {
  const source = 'const a = "🌱"; const b = "你好";\r\nlet c = 2;\rlet d = 3;'
  const doc = EditorState.create({ doc: source }).doc
  const result = await manager.parse('JavaScript', source)
  const identifiers = result.preview.filter(node => node.type === 'identifier')
  assert.deepEqual(identifiers.map(n => doc.sliceString(n.from, n.to)), ['a', 'b', 'c', 'd'])
  for (const n of identifiers) {
    assert.equal(doc.line(n.startLine + 1).from + n.startColumn, n.from)
    assert.equal(doc.line(n.endLine + 1).from + n.endColumn, n.to)
  }
  assert.ok(measure(source).sizeBytes > doc.length)
})

test('deep traversal is iterative and depth and diagnostic limits are independent of counts', async () => {
  const result = await manager.parse('JavaScript', 'let x=' + '('.repeat(900) + '1' + ')'.repeat(900))
  assert.ok(result.maxDepth > 900)
  assert.equal(result.incomplete, false)
  assert.ok(result.truncated && result.preview.every(n => n.depth < limits.depth))
  const errors = await manager.parse('JavaScript', 'let a = ;\n'.repeat(60))
  assert.equal(errors.errors, 60)
  assert.equal(errors.diagnostics.length, limits.diagnostics)
  assert.equal(errors.preview.length, limits.preview)
})

test('small traversal budget marks partial metrics and releases the cursor', async t => {
  await Parser.init()
  const parser = new Parser()
  t.after(() => parser.delete())
  parser.setLanguage(await Language.load(new URL('../src/assets/tree-sitter/tree-sitter-python.wasm', import.meta.url)))
  const tree = parser.parse('a = 3\nb = 2')
  const cursor = tree.walk()
  const deleted = t.mock.method(cursor, 'delete')
  t.mock.method(tree, 'walk', () => cursor)
  try {
    const result = inspectTree(tree, 3)
    assert.equal(result.visited, 3)
    assert.equal(result.incomplete, true)
    assert.equal(result.truncated, true)
    assert.equal(deleted.mock.callCount(), 1)
  } finally { tree.delete() }
})

test('one runtime, one load per grammar, tree deletion on each file and idempotent disposal', async t => {
  await Parser.init()
  const load = t.mock.method(Language, 'load')
  const deleted = t.mock.method(Parser.prototype, 'delete')
  const parse = Parser.prototype.parse
  const cleanups = []
  t.mock.method(Parser.prototype, 'parse', function (source) {
    const tree = parse.call(this, source)
    cleanups.push(t.mock.method(tree, 'delete'))
    return tree
  })
  const init = t.mock.fn(async () => ({ Parser, Language }))
  const m = createParserManager(init)
  for (const language of ['Python', 'Python', 'TypeScript', 'Python']) {
    assert.equal((await m.parse(language, 'x=1')).status, 'parsed')
  }
  m.dispose()
  m.dispose()
  assert.equal(init.mock.callCount(), 1)
  assert.equal(load.mock.callCount(), 2)
  assert.equal(deleted.mock.callCount(), 1)
  assert.equal(cleanups.length, 4)
  for (const cleanup of cleanups) assert.equal(cleanup.mock.callCount(), 1)
})

test('rejected initialization is sanitized, deduplicated and retryable with a fresh lifecycle', async () => {
  let attempts = 0
  const m = createParserManager(async () => {
    if (++attempts === 1) throw Error('raw detail')
    await Parser.init()
    return { Parser, Language }
  })
  for (const result of await Promise.all([m.parse('Python', ''), m.parse('Python', '')])) {
    assert.deepEqual(result, { status: 'failed', reason: 'runtime', language: 'Python' })
  }
  m.dispose()
  assert.equal((await m.parse('Python', 'x=1')).status, 'parsed')
  m.dispose()
})

test('grammar fetch failures preserve statistics and allow another language', async () => {
  await Parser.init()
  const m = createParserManager(async () => ({ Parser, Language: {
    load: url => url.href.includes('python') ? Promise.reject(Error('private')) : Language.load(url),
  } }))
  const parsing = await m.parse('Python', 'a=1')
  assert.equal(parsing.reason, 'grammar')
  assert.ok(validReply({ ...identity, path: 'a.py', type: 'FILE_COMPLETED', parsing, symbols: { status: 'skipped' }, metrics: measure('a=1') }))
  assert.equal((await m.parse('JavaScript', 'x=1')).status, 'parsed')
  m.dispose()
})

test('protocol blocks extra fields, false status, wrong grammar, invalid depth, ranges and diagnostics', async () => {
  const source = 'let a = ;'
  const parsing = await manager.parse('JavaScript', source)
  const base = { ...identity, type: 'FILE_COMPLETED', path: 'a.js', metrics: measure(source) }
  const root = parsing.preview[0]
  for (const changes of [
    { status: 'ok' }, { status: 'unsupported' }, { language: 'TSX' }, { visited: Infinity },
    { diagnostics: Array(21).fill(parsing.diagnostics[0]) }, { parseMs: -1 }, { content: 'private' },
    { preview: [{ ...root, depth: 10 }] }, { preview: [{ ...root, to: -1 }] },
    { preview: [{ ...root, from: 6, to: 3 }] }, { preview: [{ ...root, endLine: 30 }] },
    { preview: [{ ...root, text: 'private' }] },
  ]) assert.equal(validReply({ ...base, symbols: { status: 'failed' }, parsing: { ...parsing, ...changes } }), false)
  assert.ok(validReply({ ...base, path: 'README.md', symbols: { status: 'unsupported' }, parsing: { status: 'unsupported' } }))
  assert.equal(validRequest({ ...identity, treeSha: '', type: 'PROCESS_FILE', path: 'a.ts', content: '', last: true }), false)
})

test('worker serializes asynchronous initialization, binds its snapshot and checks UTF-8 bytes', async t => {
  const messages = []
  globalThis.self = { postMessage: data => messages.push(data) }
  t.after(() => { delete globalThis.self })
  await import('../src/workers/analysis.worker.ts')
  const dispatch = changes => globalThis.self.onmessage({
    data: { ...identity, path: 'demo.py', type: 'PROCESS_FILE', content: 'a=1', last: false, ...changes },
  })
  const pending = dispatch({})
  await dispatch({ path: 'another.py' })
  await pending
  assert.equal(messages[0].type, 'ERROR')
  assert.equal(messages[1].parsing.status, 'parsed')
  await dispatch({ treeSha: 'a'.repeat(40) })
  assert.equal(messages.at(-1).type, 'ERROR')
  await dispatch({ content: '🌱'.repeat(sourceLimit / 4 + 1) })
  assert.equal(messages.at(-1).type, 'FILE_FAILED')
  await dispatch({ path: 'README.md', last: true })
  assert.equal(messages.at(-1).parsing.status, 'unsupported')
  assert.equal(messages.at(-1).metrics.totalLines, 1)
})

test('syntax selection checks repository, snapshot, path and blob independently', () => {
  const file = { ...identity, path: 'a.py', blobSha: 'd'.repeat(40) }
  const run = { ...identity, files: [{ ...file, parsing: { status: 'parsed' } }] }
  assert.equal(matchingSyntax(run, file).status, 'parsed')
  for (const key of ['repositoryId', 'treeSha', 'path', 'blobSha']) assert.equal(matchingSyntax(run, { ...file, [key]: 'old' }), undefined)
})

test('known support excludes blocked and duplicate paths, counts recovery and distinguishes failures', () => {
  const nodes = ['a.py', 'a.py', 'z.ts', 'x.tsx', 'b.js', 'vendor/c.js', 'a.md'].map(path =>
    ({ path, name: path.split('/').at(-1), type: 'file', sha: 'e'.repeat(40), mode: '100644', size: 8 }))
  const known = supportedCount({ nodes, partial: true })
  assert.equal(known, 4)
  const summary = parsingSummary(known, ['a.py', 'b.js', 'a.md'], [
    { parsing: { status: 'parsed-with-errors', language: 'Python', visited: 2, parseMs: 3, incomplete: false } },
    { parsing: { status: 'failed', language: 'JavaScript', reason: 'runtime' } },
    { parsing: { status: 'unsupported' } },
  ])
  assert.deepEqual([summary.parsed, summary.recovered, summary.failed, summary.unsupported, summary.supportedLoaded, summary.supportedTree],
    [1, 1, 1, 1, 2, 4])
  assert.equal(parsingSummary(0, ['a.md'], []).supportedLoaded, 0)
})
