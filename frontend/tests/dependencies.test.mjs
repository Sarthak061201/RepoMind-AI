import { graphFor } from '../src/services/graph/overview.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createParserManager } from '../src/services/analysis/parsing/parserManager.ts'
import { extractImports } from '../src/services/analysis/dependencies/extract.ts'
import { createResolver } from '../src/services/analysis/dependencies/resolve.ts'
import { dependencyCollector, buildDependencyIndex } from '../src/services/analysis/dependencies/index.ts'
import { createAnalysisController } from '../src/services/analysis/analysisController.ts'
import { createSourceService } from '../src/services/github/sourceService.ts'
import { importLimits } from '../src/types/dependencies.ts'
import { validReply } from '../src/workers/workerProtocol.ts'
import { measure } from '../src/services/analysis/sourceStatistics.ts'
import { languageFor } from '../src/services/analysis/parsing/languageRegistry.ts'

const manager = createParserManager()
test.after(manager.dispose)
const sha = 'a'.repeat(40)

async function packet(path, content, identity = { jobId: 1, repositoryId: 42, treeSha: sha, blobSha: sha }) {
  const language = languageFor(path)
  let imports
  const parsing = await manager.parse(language, content, tree => { imports = extractImports(tree, language) })
  const result = { ...identity, path, type: 'FILE_COMPLETED', metrics: measure(content), parsing, imports, symbols: { status: 'failed' } }
  assert.ok(validReply(result), path)
  return result
}

function inventory(paths, local = false) {
  return { repositoryId: local ? 'zip:' + globalThis.crypto.randomUUID() : 42, treeSha: local ? null : sha,
    partial: false, nodes: paths.map(path => ({ path, name: path.split('/').at(-1), type: 'file',
      local, sha: local ? null : sha, mode: local ? null : '100644', size: 1 })) }
}

test('JS multiline aliases, namespace and side effects ignore comments, strings and member calls', async () => {
  const { imports } = await packet('a.js', [
    '// import bad from "fake"', 'const sample = "require(foo)"', 'obj.require("also-fake")',
    'import Main, { foo as bar,', ' baz } from "./lib"', 'import * as api from "./api"', 'import "./theme.css"',
  ].join('\n'))
  assert.equal(imports.status, 'complete')
  assert.deepEqual(imports.items.map(i => [i.specifier, i.names, i.kind]), [
    ['./lib', ['Main', 'foo as bar', 'baz'], 'import'], ['./api', ['* as api'], 'import'], ['./theme.css', [], 'side-effect'],
  ])
})

test('TS type-only, mixed imports, named and wildcard re-exports and import assignment', async () => {
  const { imports } = await packet('m.ts', [
    'import type {Model} from "./types"', 'import {type T, value} from "./m"', 'import {type U} from "./u"',
    'export type {A as B} from "./a"', 'export * from "./all"', 'export {value}', 'import json = require("./data.json")',
  ].join('\n'))
  assert.deepEqual(imports.items.map(i => i.typeOnly), [true, false, true, true, false, false])
  assert.deepEqual(imports.items.slice(3).map(i => i.kind), ['re-export', 're-export', 'require'])
  assert.deepEqual(imports.items[3].names, ['A as B'])
})

test('TSX dynamic imports and CommonJS omit computed expression text', async () => {
  const { imports } = await packet('view.tsx', [
    'const element = <div>require(fake)</div>', 'const cfg = require("./cfg")', 'const x = import("./lazy")',
    'require(secretVariable)', 'import("./" + secretVariable)',
  ].join('\n'))
  assert.deepEqual(imports.items.map(i => [i.kind, i.specifier]), [
    ['require', './cfg'], ['dynamic', './lazy'], ['require', null], ['dynamic', null],
  ])
  assert.ok(!JSON.stringify(imports).includes('secretVariable'))
})

test('Unicode UTF-16 positions refer to entire LF-normalized statements', async () => {
  const source = '/* 🦀 */ import { α,\r\n β } from "./λ";\r\n'
  const { imports } = await packet('x.ts', source)
  const { range } = imports.items[0]
  assert.equal(range.startColumn, '/* 🦀 */ '.length)
  assert.equal(range.endLine, 1)
  assert.equal(source.replaceAll('\r', '').slice(range.from, range.to), 'import { α,\n β } from "./λ";')
})

test('Python dotted, alias, future and multiline imports retain module boundaries', async () => {
  const { imports } = await packet('app.py', [
    'from __future__ import annotations', 'import os, pandas as pd, package.module',
    'from .services import api', 'from ..models.user import User', 'from package import (a,', ' b as c)',
    '# import fake', 'sample = "from x import fake"',
  ].join('\n'))
  assert.deepEqual(imports.items.map(i => i.specifier), ['__future__', 'os', 'pandas', 'package.module', '.services', '..models.user', 'package'])
  assert.deepEqual(imports.items[2].names, ['pandas as pd'])
  assert.deepEqual(imports.items.at(-1).names, ['a', 'b as c'])
})

test('resolver handles normalization, directory index, explicit assets, case and ambiguity', () => {
  const resolve = createResolver(inventory(['src/a.ts', 'lib/index.tsx', 'src/theme.css', 'src/x.ts', 'src/x.js', 'src/a/index.js']))
  const lookup = specifier => resolve('src/app.tsx', { specifier, kind: 'import' })
  assert.equal(lookup('../src/./a.ts').target, 'src/a.ts')
  assert.equal(lookup('../lib').target, 'lib/index.tsx')
  assert.equal(lookup('./theme.css').target, 'src/theme.css')
  assert.equal(lookup('./Theme.css').status, 'unresolved')
  assert.equal(lookup('./missing').status, 'unresolved')
  assert.equal(lookup('./x').status, 'ambiguous')
  assert.equal(lookup('./a').status, 'ambiguous')
  assert.equal(lookup('./a/').target, 'src/a/index.js')
})

test('resolver distinguishes packages, aliases, computed inputs and unsafe paths', () => {
  const resolve = createResolver(inventory(['x.js']))
  const lookup = specifier => resolve('a.js', { kind: 'dynamic', specifier })
  for (const s of ['../../x', '/x', 'C:/x', './..\\x', 'https://example.org/x', '@/x', '~/lib', './%2e%2e/x', '#lib'])
    assert.equal(lookup(s).status, 'unsupported', s)
  assert.equal(lookup('react').status, 'external')
  assert.equal(lookup('@org/pkg/sub').status, 'external')
  assert.equal(lookup(null).status, 'non-literal')
})

test('Python package entry points and relative modules do not assume every name is a file', async () => {
  const resolve = createResolver(inventory(['__init__.py', 'pkg/__init__.py', 'pkg/a.py', 'pkg/models/user.py', 'pkg/sub/sibling.py', 'pkg/other.py', 'pkg/other/__init__.py']))
  const path = 'pkg/sub/app.py'
  const { imports } = await packet(path, [
    'from pkg import a, b', 'from . import sibling as alias', 'from ..models.user import User', 'import pkg.a',
    'import pkg.other', 'import os', 'from ....x import y', 'from pkg.unknown import missing', 'from ... import *',
  ].join('\n'))
  assert.deepEqual(imports.items.map(i => { const r = resolve(path, i); return r.target ?? r.status }),
    ['pkg/__init__.py', 'pkg/sub/sibling.py', 'pkg/models/user.py', 'pkg/a.py', 'ambiguous', 'external', 'unsupported', 'unresolved', '__init__.py'])
})

test('repeated and circular relationships keep occurrences, unique neighbors and stable IDs', async () => {
  const tree = inventory(['a.js', 'b.js'])
  const collect = dependencyCollector(tree, [])
  const files = []
  for (const [path, content] of [['a.js', 'import "./b"; require("./b")'], ['b.js', 'export * from "./a"']]) {
    const { parsing, imports } = await packet(path, content)
    files.push({ dependencies: collect(path, sha, parsing, imports) })
    assert.deepEqual(files.at(-1).dependencies.items, dependencyCollector(tree, [])(path, sha, parsing, imports).items)
  }
  const index = buildDependencyIndex(files)
  assert.equal(index.relationships, 2)
  assert.equal(new Set(index.items.map(i => i.id)).size, 3)
  assert.deepEqual([...index.forward.get('a.js')], ['b.js'])
  assert.deepEqual([...index.reverse.get('b.js')], ['a.js'])
  assert.equal(index.incoming.get('b.js').length, 2)
})

test('worker validator rejects forged statuses, payloads, kinds, coordinates and names', async () => {
  const valid = await packet('m.js', 'import "x"')
  const item = valid.imports.items[0]
  for (const changes of [{ kind: 'from' }, { specifier: null }, { source: 'extra' }, { typeOnly: 1 },
    { names: ['\0'] }, { range: { ...item.range, to: 10000 } }]) {
    assert.equal(validReply({ ...valid, imports: { ...valid.imports, items: [{ ...item, ...changes }] } }), false)
  }
  assert.equal(validReply({ ...valid, imports: { ...valid.imports, status: 'unknown' } }), false)
})

test('file limits truncate names and occurrences, byte and job limits include retained results', async () => {
  const names = Array.from({ length: 30 }, (_, i) => 'x' + i).join(',')
  const { parsing, imports } = await packet('f.js', 'import {' + names + '} from "x";\n' +
    'import "' + 'x'.repeat(513) + '";\n' + 'require("y");\n'.repeat(201))
  assert.equal(imports.status, 'partial')
  assert.equal(imports.items.length, importLimits.file)
  assert.equal(imports.items[0].names.length, importLimits.names)
  assert.equal(imports.items[1].specifier, 'y')
  for (const dependencies of [{ items: Array(importLimits.job - 1), bytes: 0 }, { items: [], bytes: importLimits.bytes }]) {
    const result = dependencyCollector(inventory(['f.js']), [{ dependencies }])('f.js', sha, parsing, imports)
    assert.equal(result.status, 'partial')
    assert.equal(result.items.length, dependencies.bytes ? 0 : 1)
  }
})

function harness(t, local, count = 3) {
  const tree = inventory([...Array.from({ length: count }, (_, i) => 'src/a' + i + '.js'), 'target.js'], local)
  const text = 'import "../target"'
  for (const node of tree.nodes) node.size = text.length
  const reads = []
  const provider = { tree, kind: local ? 'zip' : 'github', accepts: () => true, dispose() {},
    async read(node) { reads.push(node.path); return { data: { text, bytes: text.length }, limits: null } } }
  const cache = createSourceService(provider, tree, () => {}, () => {})
  const workers = []
  const controller = createAnalysisController(() => {
    const worker = { terminate() {}, async postMessage({ jobId, repositoryId, treeSha, blobSha, path, content }) {
      const data = await packet(path, content, { jobId, repositoryId, treeSha, blobSha })
      this.onmessage?.({ data })
    } }
    workers.push(worker)
    return worker
  })
  t.after(() => { controller.clear(); cache.dispose() })
  function run(mode) {
    return new Promise(resolve => {
      const off = controller.subscribe(() => {
        const result = controller.snapshot()
        if (result.status !== 'statistics') { off(); resolve(result) }
      })
      if (mode === 'loaded') controller.start(tree, cache)
      else controller.start(tree, cache, provider, 'src', mode === 'resume')
    })
  }
  return { tree, provider, reads, cache, controller, run, workers }
}

test('GitHub and ZIP folder jobs resolve known unprocessed targets without additional reads', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw Error() })
  const ids = new Set()
  for (const local of [true, false]) {
    const h = harness(t, local)
    h.tree.partial = true
    const result = await h.run()
    assert.equal(result.partial, true)
    assert.equal(result.dependencies.relationships, 3)
    assert.equal(result.dependencies.reverse.get('target.js').size, 3)
    const graph = graphFor(result)
    assert.equal(graph.stats.connections, 3)
    assert.equal(graph.stats.referenced, 1)
    assert.equal(graph.index.graph.coverage.partial, true)
    assert.equal(graphFor(result), graph)
    assert.equal(h.reads.length, 3)
    assert.ok(!h.reads.includes('target.js'))
    ids.add(result.dependencies.items[0].id)
  }
  assert.equal(ids.size, 2)
  assert.equal(network.mock.callCount(), 0)
})

test('loaded-only job still resolves evicted paths and repository mode exceeds preview capacity', async t => {
  const h = harness(t, true, 35)
  await h.cache.select(h.tree.nodes.at(-1))
  for (const node of h.tree.nodes.slice(0, 35)) await h.cache.select(node)
  assert.equal(h.cache.list().length, 30)
  assert.ok(!h.cache.list().some(r => r.path === 'target.js'))
  const loaded = await h.run('loaded')
  assert.equal(loaded.dependencies.relationships, 30)
  assert.equal(graphFor(loaded).stats.files, 31)
  assert.equal(graphFor(loaded).index.graph.coverage.scope, null)
  assert.equal(h.reads.length, 36)
  const result = await h.run()
  assert.equal(result.dependencies.relationships, 35)
  assert.equal(graphFor(result).stats.connections, 35)
  const fresh = await h.run()
  assert.notEqual(graphFor(result), graphFor(fresh))
  assert.equal(graphFor(fresh).stats.connections, 35)
  assert.equal(h.reads.length, 46)
})

test('cancel and resume keep prior occurrences once, clear and snapshot switch reject stale replies', async t => {
  const h = harness(t, true)
  const read = h.provider.read
  h.provider.read = async node => {
    if (node.path === 'src/a1.js') h.controller.cancel()
    return read(node)
  }
  const cancelled = await h.run()
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.dependencies.items.length, 1)
  assert.equal(graphFor(cancelled).stats.connections, 1)
  assert.ok(graphFor(cancelled).index.graph.coverage.partial)
  h.provider.read = read
  const resumed = await h.run('resume')
  assert.equal(resumed.dependencies.items.length, 3)
  assert.equal(graphFor(resumed).stats.connections, 3)
  assert.equal(graphFor(resumed).stats.occurrences.internal, 3)
  assert.equal(resumed.dependencies.items[0].id, cancelled.dependencies.items[0].id)
  const previous = h.tree.repositoryId
  h.controller.clear()
  assert.equal(h.controller.snapshot(), undefined)
  assert.equal(graphFor(h.controller.snapshot()), undefined)
  h.tree.repositoryId = 'zip:' + globalThis.crypto.randomUUID()
  const next = h.run()
  const old = await packet('src/a0.js', 'import "../target"', {
    jobId: 3, repositoryId: previous, treeSha: null, blobSha: null,
  })
  h.workers.at(-1).onmessage?.({ data: old })
  const switched = await next
  assert.ok(switched.dependencies.items.every(i => i.repositoryId === h.tree.repositoryId))
  assert.equal(graphFor(switched).index.graph.snapshot.repositoryId, h.tree.repositoryId)
  assert.ok(!graphFor(switched).index.hasNode(graphFor(resumed).index.graph.nodes[0].id))
})
