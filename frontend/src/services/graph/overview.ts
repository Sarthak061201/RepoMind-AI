import type { SourceRun } from '../../types/analysis'
import { buildGraph, compare, indexGraph, type GraphIndex } from './build.ts'
import { circularGroups, weakComponents } from './components.ts'

export function statistics(index: GraphIndex, circles = circularGroups(index), groups = weakComponents(index)) {
  const { nodes, edges, coverage } = index.graph
  const rank = (key: 'incoming' | 'outgoing' | 'degree') => nodes.filter(n => n[key] > 0)
    .sort((a, b) => b[key] - a[key] || compare(a.filePath, b.filePath)).slice(0, 10)
  const incoming = rank('incoming'), outgoing = rank('outgoing'), connected = rank('degree')
  const isolated = nodes.filter(n => !n.degree && n.analysis !== 'referenced-only')
  const referenced = nodes.filter(n => n.analysis === 'referenced-only').length
  const average = nodes.length ? edges.length / nodes.length : 0
  return {
    files: nodes.length, analyzed: nodes.length - referenced, referenced,
    connections: edges.length, occurrences: coverage.counts,
    selfImports: edges.filter(e => e.source === e.target).length,
    circularGroups: circles.length, circularFiles: circles.reduce((sum, group) => sum + group.size, 0),
    components: groups.length, largest: groups.reduce((best, group) => group.length > best.length ? group : best, [] as string[]),
    isolated, maxIncoming: incoming[0]?.incoming ?? 0, maxOutgoing: outgoing[0]?.outgoing ?? 0,
    averageIncoming: average, averageOutgoing: average, incoming, outgoing, connected,
  }
}

export function analyzeGraph(run: SourceRun) {
  const start = performance.now()
  const index = indexGraph(buildGraph(run))
  const circles = circularGroups(index)
  const groups = weakComponents(index)
  const stats = statistics(index, circles, groups)
  return { index, circles, groups, stats, durationMs: performance.now() - start }
}

const summaries = new WeakMap<SourceRun, ReturnType<typeof analyzeGraph>>()

export function graphFor(run?: SourceRun) {
  if (!run || run.status === 'statistics') return
  let value = summaries.get(run)
  if (!value) {
    value = analyzeGraph(run)
    summaries.set(run, value)
  }
  return value
}
