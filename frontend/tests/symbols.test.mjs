import { Buffer } from 'node:buffer'
import test from 'node:test'
import assert from 'node:assert/strict'
import { EditorState } from '@codemirror/state'
import { Parser, Tree } from 'web-tree-sitter'
import { createParserManager } from '../src/services/analysis/parsing/parserManager.ts'
import { languageFor } from '../src/services/analysis/parsing/languageRegistry.ts'
import { extractSymbols, newBudget } from '../src/services/analysis/symbols/symbolExtractor.ts'
import { buildIndex, matches, sameFile } from '../src/services/analysis/symbols/symbolIndex.ts'
import { measure } from '../src/services/analysis/sourceStatistics.ts'
import { validReply } from '../src/workers/workerProtocol.ts'
import { symbolLimits } from '../src/types/symbols.ts'

const manager = createParserManager()
test.after(manager.dispose)
const identity = { jobId: 1, repositoryId: 7, treeSha: 'a'.repeat(40), blobSha: 'b'.repeat(40) }

async function analyze(path, source, options = {}) {
  const file = { ...identity, path, ...options.file }
  const language = languageFor(path)
  let symbols
  const parsing = await manager.parse(language, source, tree => {
    symbols = extractSymbols(tree, language, file, options.budget, options.traversal)
  })
  const packet = { ...file, type: 'FILE_COMPLETED', parsing, metrics: measure(source), symbols }
  assert.ok(validReply(packet), 'expected a valid packet for ' + path)
  return packet
}

const names = result => result.symbols.items.map(s => s.qualifiedName)
const byName = result => new Map(result.symbols.items.map(s => [s.qualifiedName, s]))

test('Python scope stack distinguishes class members, nested locals and decorated definitions', async () => {
  const packet = await analyze('service.py', [
    '@register("secret")', 'class Service:', '    def __init__(self): pass',
    '    @staticmethod', '    def validate(x): pass', '    @classmethod', '    def make(cls): pass',
    '    def create(self, name):', '        def validate(): pass', '        class Local: pass',
    '    class Nested:', '        def run(self): pass', '@wrapper', 'async def fetch(): pass',
    'double = lambda n: n * 2',
  ].join('\n'))
  const m = byName(packet)
  assert.deepEqual(names(packet), ['Service', 'Service.__init__', 'Service.validate', 'Service.make', 'Service.create',
    'Service.create.validate', 'Service.create.Local', 'Service.Nested', 'Service.Nested.run', 'fetch', 'double'])
  assert.equal(m.get('Service.__init__').kind, 'constructor')
  assert.equal(m.get('Service.create').kind, 'method')
  assert.equal(m.get('Service.create.validate').kind, 'function')
  assert.equal(m.get('Service.create.validate').parentId, m.get('Service.create').id)
  assert.equal(m.get('Service.Nested.run').kind, 'method')
  assert.deepEqual(m.get('Service.validate').modifiers, ['static'])
  assert.deepEqual(m.get('Service.make').modifiers, ['classmethod'])
  assert.deepEqual(m.get('Service').decorators, ['complex'])
  assert.deepEqual(m.get('fetch').decorators, ['wrapper'])
  assert.ok(m.get('fetch').modifiers.includes('async'))
  assert.equal(m.get('double').parameters[0].name, 'n')
  assert.ok(!JSON.stringify(packet).includes('secret'))
})

test('Python stubs retain default presence and variadics without expressions, separators or type text', async () => {
  const packet = await analyze('x.pyi', 'def f(a: int, /, b: str = "private", *args: float, c=None, **kwargs): ...')
  const [f] = packet.symbols.items
  assert.equal(f.parameterCount, 5)
  assert.deepEqual(f.parameters.map(p => p.name), ['a', 'b', 'args', 'c', 'kwargs'])
  assert.deepEqual(f.parameters.map(p => p.rest), [false, false, true, false, true])
  assert.deepEqual(f.parameters.map(p => p.hasDefault), [false, true, false, true, false])
  assert.ok(f.modifiers.includes('declaration'))
  assert.ok(!JSON.stringify(f).includes('private'))
})

test('JS declarations, bindings, expressions, nested generators, exports and anonymous callbacks', async () => {
  const packet = await analyze('a.mjs', [
    'export default async function login(x) { function* nested(){yield x} }',
    'export const logout = () => {}', 'const bound = function inner(a) {}',
    'queue(function named() {}); queue(() => {}); login();', 'assigned = async x => x',
  ].join('\n'))
  assert.deepEqual(names(packet), ['login', 'login.nested', 'logout', 'bound', 'named', 'assigned'])
  const m = byName(packet)
  assert.deepEqual(m.get('login').modifiers.sort(), ['async', 'default', 'export'])
  assert.ok(m.get('login.nested').modifiers.includes('generator'))
  assert.ok(m.get('logout').modifiers.includes('export'))
  assert.equal(m.get('assigned').parameters[0].name, 'x')
})

test('JS class expressions, static and instance methods, accessors and owned object methods', async () => {
  const packet = await analyze('a.cjs', [
    'class A { constructor() {} static make() {} run() {} get x() {} set x(v) {} }',
    'const B = class Internal { run() {} }',
    'const tools = { run() {}, nested: { ignored() {} } }',
    'consume({ ignored() {} })',
  ].join('\n'))
  const m = byName(packet)
  assert.deepEqual(names(packet), ['A', 'A.constructor', 'A.make', 'A.run', 'A.x', 'A.x', 'B', 'B.run', 'tools', 'tools.run'])
  assert.equal(m.get('A.constructor').kind, 'constructor')
  assert.ok(m.get('A.make').modifiers.includes('static'))
  assert.notEqual(m.get('A.run').id, m.get('B.run').id)
  assert.deepEqual(packet.symbols.items.filter(s => s.name === 'x').map(s => s.kind), ['getter', 'setter'])
})

test('TypeScript namespaces, interfaces, generic methods, abstract signatures, enums and aliases', async () => {
  const packet = await analyze('a.mts', [
    'export namespace N {', 'export interface Shape<T> { area(x?: T): number }',
    'type Id = string', 'enum Kind { A, B }',
    'abstract class Base { abstract read<T>(x:T): T; run() {} }', '}',
  ].join('\n'))
  assert.deepEqual(names(packet), ['N', 'N.Shape', 'N.Shape.area', 'N.Id', 'N.Kind', 'N.Base', 'N.Base.read', 'N.Base.run'])
  const m = byName(packet)
  assert.equal(m.get('N.Shape.area').parameters[0].optional, true)
  assert.equal(m.get('N.Shape.area').kind, 'signature')
  assert.ok(m.get('N.Base').modifiers.includes('abstract'))
  assert.ok(m.get('N.Base.read').modifiers.includes('generic'))
  assert.equal(m.get('N.Base.run').kind, 'method')
  assert.equal(m.get('N.Id').kind, 'type')
  assert.equal(m.get('N.Kind').kind, 'enum')
})

test('overloads have unique IDs and only one implementation', async () => {
  const packet = await analyze('util.ts', [
    'function f(a:number):number;', 'function f(a:string):string;',
    'function f<T>(a:T):T { return a }',
  ].join('\n'))
  const index = buildIndex([packet])
  assert.equal(index.counts.function, 1)
  assert.equal(index.counts.signature, 2)
  assert.equal(new Set(index.items.map(i => i.id)).size, 3)
  assert.ok(index.items[2].modifiers.includes('generic'))
})

test('typed arrows capture only safe metadata for defaults, complex patterns and rest', async () => {
  const packet = await analyze('a.cts', 'const format = <T>(x=secret(), { a }: PrivateType, ...q:T[]) => x')
  const [f] = packet.symbols.items
  assert.equal(f.parameterCount, 3)
  assert.equal(f.parameters[0].hasDefault, true)
  assert.equal(f.parameters[1].name, null)
  assert.equal(f.parameters[1].complex, true)
  assert.equal(f.parameters[2].rest, true)
  assert.ok(!/secret|PrivateType/.test(JSON.stringify(f)))
})

test('JSX candidates require syntax evidence, not capitalization', async () => {
  const packet = await analyze('app.tsx', [
    'export default function App() { return (<main />) }',
    'export const Row = (p: Props) => <li>{p.name}</li>',
    'function Calculate(){return 42}', 'const nested = () => () => <div />',
  ].join('\n'))
  assert.deepEqual(packet.symbols.items.filter(s => s.modifiers.includes('jsx-return')).map(s => s.name), ['App', 'Row'])
})

test('declaration and name ranges match normalized CodeMirror UTF-16 for multiline Unicode source', async () => {
  const source = 'const smile = "😀"; function café(\r\n  变量\r\n) {\r\n return 变量\r\n}\r\n'
  const doc = EditorState.create({ doc: source }).doc
  const [f] = (await analyze('u.js', source)).symbols.items
  assert.equal(doc.sliceString(f.nameRange.from, f.nameRange.to), 'café')
  assert.equal(f.nameRange.startColumn, 'const smile = "😀"; function '.length)
  assert.equal(doc.sliceString(f.declarationRange.from, f.declarationRange.to), 'function café(\n  变量\n) {\n return 变量\n}')
  assert.equal(f.declarationRange.endLine, 4)
  assert.equal(f.parameters[0].name, '变量')
})

test('snapshot identity is deterministic across jobs and changes with file and snapshot', async () => {
  const first = (await analyze('a.js', 'function f(){}')).symbols.items[0]
  const same = (await analyze('a.js', 'function f(){}', { file: { jobId: 42 } })).symbols.items[0]
  assert.equal(first.id, same.id)
  for (const file of [{ path: 'b.js' }, { repositoryId: 8 }, { treeSha: 'c'.repeat(40) }, { blobSha: 'd'.repeat(40) }]) {
    const changed = (await analyze('a.js', 'function f(){}', { file })).symbols.items[0]
    assert.notEqual(first.id, changed.id)
    assert.equal(sameFile(first, changed), false)
  }
})

test('malformed initializer recovery preserves the later explicit name', async () => {
  const packet = await analyze('x.js', 'const foo = ;\nfunction visible() {}')
  assert.deepEqual(names(packet), ['visible'])
  assert.equal(packet.symbols.status, 'partial')
  assert.ok(packet.symbols.warnings.includes('syntax'))
})

test('large files extract beyond UI preview without reparsing, then stop at file cap', async t => {
  const parse = t.mock.method(Parser.prototype, 'parse')
  const packet = await analyze('a.js', Array.from({ length: 510 }, (_, i) => 'function f' + i + '(){}').join('\n'))
  assert.equal(parse.mock.callCount(), 1)
  assert.equal(packet.symbols.items.length, symbolLimits.file)
  assert.equal(names(packet).at(-1), 'f499')
  assert.ok(packet.symbols.warnings.includes('file'))
  assert.ok(packet.parsing.truncated)
})

test('scope, parameter and identifier limits are explicit', async () => {
  const nested = await analyze('deep.js', 'function a(){'.repeat(34) + '}'.repeat(34))
  assert.equal(nested.symbols.items.length, 32)
  assert.ok(nested.symbols.warnings.includes('scope'))
  const args = Array.from({ length: 55 }, (_, i) => 'p' + i).join(',')
  const packet = await analyze('x.js', 'function f(' + args + '){} function ' + 'a'.repeat(257) + '(){}')
  assert.equal(packet.symbols.items[0].parameterCount, 55)
  assert.equal(packet.symbols.items[0].parameters.length, 50)
  assert.deepEqual(packet.symbols.warnings, ['parameters', 'name'])
})

test('aggregate job, traversal and serialized byte limits preserve earlier results', async () => {
  const budget = { ...newBudget(), remaining: 2 }
  await analyze('a.js', 'function a(){}', { budget })
  const result = await analyze('b.js', 'function b(){} function c(){}', { budget })
  assert.deepEqual(names(result), ['b'])
  assert.ok(result.symbols.warnings.includes('job'))
  const small = await analyze('x.js', 'function f(){}', { budget: { ...newBudget(), bytes: 5 } })
  assert.ok(small.symbols.warnings.includes('bytes'))
  const limited = await analyze('x.js', 'function f(){} function g(){}', { traversal: 3 })
  assert.deepEqual(names(limited), ['f'])
  assert.ok(limited.symbols.warnings.includes('traversal'))
})

test('worker validation rejects cross-file data, bad ancestry, unbounded or unsafe metadata', async () => {
  const packet = await analyze('app.ts', 'class App { run(a:number){} }')
  const [parent, child] = packet.symbols.items
  for (const changes of [{ id: 'changed' }, { parentId: null }, { depth: 3 }, { path: 'b.ts' },
    { treeSha: 'b'.repeat(40) }, { kind: 'bad' }, { name: 'x'.repeat(257) }, { modifiers: ['danger'] },
    { parameters: Array(51).fill(child.parameters[0]) }, { parameterCount: -1 },
    { nameRange: { ...child.nameRange, to: 900 } }, { source: 'forbidden' }]) {
    const items = [parent, { ...child, ...changes }]
    const bytes = items.reduce((n, s) => n + Buffer.byteLength(JSON.stringify(s)) + 1, 0)
    assert.equal(validReply({ ...packet, symbols: { ...packet.symbols, items, bytes } }), false)
  }
  assert.equal(validReply({ ...packet, symbols: { ...packet.symbols, items: Array(501).fill(child) } }), false)
  assert.equal(validReply({ ...packet, symbols: { ...packet.symbols, status: 'invalid' } }), false)
})

test('a failed extractor preserves syntax and measurements, releases trees and continues', async t => {
  const messages = []
  globalThis.self = { postMessage: message => messages.push(message) }
  t.after(() => { delete globalThis.self })
  const walk = Tree.prototype.walk
  const deleted = t.mock.method(Tree.prototype, 'delete')
  let visits = 0
  t.mock.method(Tree.prototype, 'walk', function () {
    if (++visits === 2) throw Error('private detail')
    return walk.call(this)
  })
  await import('../src/workers/analysis.worker.ts')
  for (const path of ['a.js', 'b.js']) {
    await globalThis.self.onmessage({ data: { ...identity, type: 'PROCESS_FILE', path, last: path === 'b.js',
      content: 'function safe() { return 42 }' } })
  }
  assert.ok(messages.every(validReply))
  assert.equal(messages[0].symbols.status, 'failed')
  assert.equal(messages[0].parsing.status, 'parsed')
  assert.equal(messages[0].metrics.totalLines, 1)
  assert.deepEqual(names(messages[1]), ['safe'])
  assert.equal(deleted.mock.callCount(), 2)
  assert.ok(!JSON.stringify(messages).includes('private detail'))
})

test('literal search matches name, qualified name, path and kind with filters', async () => {
  const packet = await analyze('lib/api.ts', 'class Api { send() {} } interface Entry {} type A = string')
  const items = buildIndex([packet]).items
  const find = (text, filter = 'All symbols') => items.filter(i => matches(i, text, filter)).map(i => i.name)
  assert.deepEqual(find('API.SEN'), ['send'])
  assert.deepEqual(find('lib/API', 'Classes'), ['Api'])
  assert.deepEqual(find('method'), ['send'])
  assert.deepEqual(find('.*'), [])
  assert.deepEqual(find('', 'Interfaces'), ['Entry'])
  assert.deepEqual(find('', 'Types'), ['A'])
  assert.deepEqual(find('', 'Functions'), [])
})
