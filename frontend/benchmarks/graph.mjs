import process from 'node:process'
import { cpus, platform, release, arch } from 'node:os'
import { performance } from 'node:perf_hooks'
import { synthetic } from '../tests/fixtures/graph.mjs'
import { buildGraph, indexGraph } from '../src/services/graph/build.ts'
import { shortestPath, traverse } from '../src/services/graph/queries.ts'
import { weakComponents, circularGroups } from '../src/services/graph/components.ts'
import { statistics } from '../src/services/graph/overview.ts'

function measure(run) {
  const time = () => performance.now()
  const start = time()
  const graph = buildGraph(run)
  const built = time()
  const index = indexGraph(graph)
  const indexed = time()
  const circles = circularGroups(index)
  const strong = time()
  const groups = weakComponents(index)
  const weak = time()
  statistics(index, circles, groups)
  const end = time()
  const first = graph.nodes[0].id, last = graph.nodes.at(-1).id
  traverse(index, first)
  const bfs = time()
  shortestPath(index, first, last)
  const path = time()
  return [built-start, indexed-built, bfs-end, path-bfs, strong-indexed, weak-strong, end-start]
}

process.stdout.write([process.version, platform(), release(), arch(), cpus()[0].model].join(' ') + '\n\n')
process.stdout.write('| Files | Shape | Edges | Build | Index | BFS | Path | SCC | Weak | Total |\n|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|\n')
for (const size of [10,100,500,1000,5000]) {
  for (const shape of ['chain','branch','dense','cycle','disconnected']) {
    const run = synthetic(size, shape)
    for (let i = 0; i < 3; i++) measure(run)
    const samples = Array.from({length: 11}, () => measure(run))
    const medians = samples[0].map((_, i) => samples.map(row => row[i]).sort((a,b) => a-b)[5].toFixed(4))
    process.stdout.write('| ' + [size,shape,run.dependencies.relationships,...medians].join(' | ') + ' |\n')
  }
}
