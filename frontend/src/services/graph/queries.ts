import { maxNodes, type GraphIndex } from './build.ts'

export interface Limits { maxDepth?: number; maxVisited?: number }
export interface Traversal extends Limits { reverse?: boolean; strategy?: 'bfs' | 'dfs' }

function search(index: GraphIndex, start: string, options: Traversal, end?: string) {
  const { maxDepth = maxNodes, maxVisited = maxNodes, strategy, reverse } = options
  const parent = new Map<string, { id: string; edge: string }>()
  const seen = new Set<string>()
  const partial = index.graph.coverage.partial
  const result = (status: 'invalid' | 'found' | 'complete' | 'truncated', limit?: 'depth' | 'visited') =>
    ({ status, limit, partial, parent, seen })
  if (!index.hasNode(start) || (end !== undefined && !index.hasNode(end)) ||
      !Number.isSafeInteger(maxDepth) || maxDepth < 0 || !Number.isSafeInteger(maxVisited) || maxVisited < 1)
    return result('invalid')
  seen.add(start)
  if (start === end) return result('found')
  const edges = reverse ? index.getIncomingEdges : index.getOutgoingEdges
  const field = reverse ? 'source' : 'target'
  const frames = [{ id: start, depth: 0, next: 0 }]
  const dfs = strategy === 'dfs'
  const boundary = new Set<string>()
  let head = 0
  while (head < frames.length) {
    const frame = frames[dfs ? frames.length - 1 : head]
    const links = edges(frame.id)
    if (frame.next === links.length) {
      if (dfs) frames.pop()
      else head++
      continue
    }
    const edge = links[frame.next++]
    const id = edge[field]
    if (seen.has(id)) continue
    if (frame.depth >= maxDepth) { boundary.add(id); continue }
    if (seen.size >= Math.min(maxNodes, maxVisited)) return result('truncated', 'visited')
    seen.add(id)
    boundary.delete(id)
    if (end !== undefined) parent.set(id, { id: frame.id, edge: edge.id })
    if (id === end) return result('found')
    frames.push({ id, depth: frame.depth + 1, next: 0 })
  }
  return boundary.size ? result('truncated', 'depth') : result('complete')
}

export function traverse(index: GraphIndex, start: string, options: Traversal = {}) {
  const { seen, status, partial, limit } = search(index, start, options)
  return { status, partial, limit, nodeIds: [...seen].slice(1), visited: seen.size }
}

export const transitiveDependencies = (index: GraphIndex, start: string, limits: Limits = {}) =>
  traverse(index, start, { ...limits, strategy: 'bfs', reverse: false })
export const transitiveDependents = (index: GraphIndex, start: string, limits: Limits = {}) =>
  traverse(index, start, { ...limits, strategy: 'bfs', reverse: true })

export function shortestPath(index: GraphIndex, start: string, end: string, limits: Limits = {}) {
  const { parent, status, partial, limit, seen } = search(index, start,
    { maxDepth: limits.maxDepth, maxVisited: limits.maxVisited }, end)
  const nodeIds: string[] = [], edgeIds: string[] = []
  if (status === 'found') {
    nodeIds.push(end)
    while (end !== start) {
      const prev = parent.get(end)!
      edgeIds.push(prev.edge)
      nodeIds.push(prev.id)
      end = prev.id
    }
  }
  return { status: status === 'complete' ? 'no-path-observed' : status, partial, limit, visited: seen.size,
    nodeIds: nodeIds.reverse(), edgeIds: edgeIds.reverse(), hops: status === 'found' ? edgeIds.length : null }
}
