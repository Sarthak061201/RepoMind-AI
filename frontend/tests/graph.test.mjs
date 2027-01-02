import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture, synthetic } from './fixtures/graph.mjs'
import { analyzeGraph, graphFor } from '../src/services/graph/overview.ts'
import { indexGraph } from '../src/services/graph/build.ts'
import { strongComponents } from '../src/services/graph/components.ts'
import { shortestPath, traverse, transitiveDependents, transitiveDependencies } from '../src/services/graph/queries.ts'

function example(paths, links) {
  const data = analyzeGraph(fixture([...paths], links.split(' ').filter(Boolean).map(pair => [...pair])))
  const id = path => data.index.getNodeByPath(path).id
  const ids = names => [...names].map(id)
  return { ...data, id, ids }
}

test('empty and singleton graphs have finite metrics and no invented edges', () => {
  const empty = example('', '').stats
  assert.deepEqual([empty.files, empty.components, empty.averageIncoming, empty.averageOutgoing, empty.maxIncoming, empty.maxOutgoing], [0,0,0,0,0,0])
  const { stats } = example('A', '')
  assert.equal(stats.components, 1)
  assert.equal(stats.isolated[0].filePath, 'A')
  assert.deepEqual(stats.incoming, [])
})

test('snapshot and path identities survive JSON, ordering and delimiter characters', () => {
  const paths = ['a/Button.tsx', 'b/Button.tsx', 'x|"#']
  const pairs = [[paths[1], paths[0]], [paths[2], paths[0]]]
  const run = fixture(paths, pairs)
  const { graph } = graphFor(run).index
  assert.deepEqual(graph, analyzeGraph(fixture([...paths].reverse(), [...pairs].reverse())).index.graph)
  const restored = indexGraph(JSON.parse(JSON.stringify(graph)))
  assert.equal(restored.getNodeByPath(paths[0]).incoming, 2)
  assert.equal(new Set(graph.nodes.map(n => n.id)).size, 3)
  assert.notEqual(graph.nodes[0].id, analyzeGraph(fixture(paths, pairs, '1')).index.graph.nodes[0].id)
  run.dependencies.items[0].repositoryId = 2
  assert.throws(() => analyzeGraph(run), /Snapshot/)
})

test('one edge preserves repeated evidence, mixed type status and referenced-only targets', () => {
  const run = fixture(['a'], [['a','b'],['a','b','internal','re-export',true],
    ...['external','unsupported','non-literal','ambiguous','unresolved'].map(status => ['a',null,status])])
  const { stats, index } = analyzeGraph(run)
  const edge = index.graph.edges[0]
  assert.deepEqual([stats.connections, stats.referenced, edge.occurrences, edge.typeOnlyCount], [1,1,2,1])
  assert.deepEqual(edge.kinds, ['import','re-export'])
  assert.deepEqual(edge.evidence, run.dependencies.items.slice(0,2).map(i => i.id))
  assert.equal(index.getEdge(edge.id), edge)
  assert.equal(index.getNode(edge.source).filePath, 'a')
  assert.equal(index.getNode(edge.target).analysis, 'referenced-only')
  assert.ok(index.graph.coverage.partial)
  assert.deepEqual(Object.values(stats.occurrences), [2,1,1,1,1,1])
  assert.deepEqual(index.getDirectDependencies(edge.source), [edge.target])
  assert.deepEqual(index.getDirectDependents(edge.target), [edge.source])
  assert.equal(index.hasEdge(edge.target, edge.source), false)
})

test('iterative BFS and DFS in both directions exclude the origin through cycles', () => {
  const { index, id, ids } = example('ABCDE','AC AB BD CE DA EA')
  assert.deepEqual(transitiveDependencies(index,id('A')).nodeIds, ids('BCDE'))
  assert.deepEqual(transitiveDependents(index,id('A')).nodeIds, ids('DEBC'))
  assert.deepEqual(traverse(index,id('A'),{strategy:'dfs'}).nodeIds, ids('BDCE'))
  assert.deepEqual(traverse(index,id('A'),{strategy:'dfs',reverse:true}).nodeIds, ids('DBEC'))
})

test('depth and node budgets distinguish actual truncation from an exact fit', () => {
  const { index, id } = example('ABC','AB BC CA')
  assert.equal(traverse(index,id('A'),{maxDepth:1}).limit, 'depth')
  assert.equal(traverse(index,id('A'),{maxDepth:2}).status, 'complete')
  assert.equal(traverse(index,id('A'),{maxVisited:2}).limit, 'visited')
  assert.equal(traverse(index,id('A'),{maxVisited:3}).status, 'complete')
  assert.equal(traverse(index,id('A'),{maxVisited:0}).status, 'invalid')
  assert.equal(shortestPath(index,id('A'),id('C'),{maxDepth:1}).status, 'truncated')
})

test('directed shortest paths choose the first equally short path with ordered edge evidence', () => {
  const { index, id, ids } = example('ABCDEF','AB BC CD AE ED AF FD DA')
  const path = shortestPath(index,id('A'),id('D'))
  assert.deepEqual(path.nodeIds, ids('AED'))
  assert.deepEqual(path.edgeIds.map(e => index.getEdge(e).target), ids('ED'))
  assert.equal(path.hops, 2)
  assert.equal(shortestPath(index,id('E'),id('E')).hops, 0)
  assert.equal(shortestPath(index,'missing',id('D')).status, 'invalid')
})

test('disconnected results propagate partial coverage and distinguish missing input', () => {
  const run = fixture(['a','b'], [])
  run.treePartial = true
  const { index } = graphFor(run)
  const path = shortestPath(index,...index.graph.nodes.map(n => n.id))
  assert.equal(path.partial, true)
  assert.equal(path.status, 'no-path-observed')
  assert.equal(path.hops, null)
  assert.equal(traverse(index,'missing').status, 'invalid')
})

test('independent and overlapping cycles, self loops and bridges yield valid witnesses', () => {
  const { circles, stats, index, ids } = example('ABCDEFGHI','AB BA BC CD DE EC ED EF FF GH')
  assert.deepEqual(circles.map(g => g.members), [ids('AB'),ids('CDE'),ids('F')])
  assert.deepEqual(circles.map(g => g.internal), [2,4,1])
  assert.equal(stats.circularFiles, 6)
  assert.equal(stats.selfImports, 1)
  assert.equal(strongComponents(index).length, 6)
  for (const group of circles) {
    assert.equal(group.cycle[0], group.cycle.at(-1))
    assert.ok(group.cycle.length >= 2)
    group.cycle.slice(1).forEach((v,i) => assert.ok(index.hasEdge(group.cycle[i],v)))
  }
})

test('weak groups include isolates, direction affects ranks and ties use paths', () => {
  const { groups, ids, stats, circles } = example('FEDCBA','AB BC DE')
  assert.deepEqual(groups, [ids('ABC'),ids('DE'),ids('F')])
  assert.deepEqual(stats.largest, ids('ABC'))
  assert.equal(stats.isolated.length, 1)
  assert.equal(stats.averageIncoming, 0.5)
  assert.equal(stats.averageOutgoing, 0.5)
  assert.deepEqual(stats.incoming.map(n => n.id), ids('BCE'))
  assert.deepEqual(stats.outgoing.map(n => n.id), ids('ABD'))
  assert.equal(stats.connected[0].degree, 2)
  assert.equal(circles.length, 0)
})

test('deep chains and large SCCs remain iterative with bounded rankings', () => {
  const { index, stats } = analyzeGraph(synthetic(5000,'chain'))
  const start = index.graph.nodes[0].id, end = index.graph.nodes.at(-1).id
  assert.equal(shortestPath(index,start,end).hops, 4999)
  assert.equal(traverse(index,end,{strategy:'dfs',reverse:true}).visited, 5000)
  assert.equal(stats.connected.length, 10)
  assert.equal(stats.circularGroups, 0)
  assert.equal(analyzeGraph(synthetic(5000,'cycle')).circles[0].cycle.length, 5001)
})

test('all three-node directed graphs agree with independent reachability and SCC checks', () => {
  for (let mask = 0; mask < 512; mask++) {
    const pairs = []
    const reach = Array.from({ length: 3 }, (_, i) => Array.from({ length: 3 }, (_, j) => {
      const link = Boolean(mask & (1 << (3 * i + j)))
      if (link) pairs.push(['ABC'[i], 'ABC'[j]])
      return link
    }))
    for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      reach[i][j] ||= reach[i][k] && reach[k][j]
    const { index, circles } = analyzeGraph(fixture([...'ABC'], pairs))
    const ids = index.graph.nodes.map(n => n.id)
    for (const [i, id] of ids.entries()) {
      const group = circles.find(g => g.members.includes(id))
      assert.deepEqual(group?.members ?? [], ids.filter((_, j) => reach[i][j] && reach[j][i]))
      assert.deepEqual(new Set(transitiveDependencies(index, id).nodeIds),
        new Set(ids.filter((_, j) => i !== j && reach[i][j])))
    }
  }
})

test('only settled results publish graphs and incomplete scans preserve partial status', () => {
  const run = fixture(['a'], [])
  run.status = 'statistics'
  assert.equal(graphFor(run), undefined)
  const failed = graphFor({ ...run, status: 'failed' })
  assert.ok(failed.index.graph.coverage.partial)
  run.status = 'completed'
  assert.equal(graphFor(run).index.graph.coverage.partial, false)
  for (const key of ['partial', 'failed']) {
    const changed = { ...run, dependencies: { ...run.dependencies, [key]: 1 } }
    assert.ok(graphFor(changed).index.graph.coverage.partial)
  }
  assert.ok(graphFor({ ...run, syntax: { unsupported: 1 } }).index.graph.coverage.partial)
})
