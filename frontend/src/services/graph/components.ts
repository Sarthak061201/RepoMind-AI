import type { GraphIndex } from './build'

function finishingOrder(index: GraphIndex) {
  const order: string[] = []
  const seen = new Set<string>()
  for (const { id } of index.graph.nodes) {
    if (seen.has(id)) continue
    seen.add(id)
    const stack = [{ id, next: 0 }]
    while (stack.length) {
      const frame = stack.at(-1)!
      const edge = index.getOutgoingEdges(frame.id)[frame.next++]
      if (!edge) {
        order.push(frame.id)
        stack.pop()
      } else if (!seen.has(edge.target)) {
        seen.add(edge.target)
        stack.push({ id: edge.target, next: 0 })
      }
    }
  }
  return order.reverse()
}

// Kosaraju's second pass follows incoming links. Weak groups use both directions.
function partition(index: GraphIndex, strong: boolean) {
  const nodes = index.graph.nodes
  const order = strong ? finishingOrder(index) : nodes.map(n => n.id)
  const membership = new Map<string, string[]>()
  for (const start of order) {
    if (membership.has(start)) continue
    const group: string[] = []
    const queue = [start]
    membership.set(start, group)
    function visit(id: string) {
      if (membership.has(id)) return
      membership.set(id, group)
      queue.push(id)
    }
    for (let i = 0; i < queue.length; i++) {
      for (const edge of index.getIncomingEdges(queue[i])) visit(edge.source)
      if (!strong) for (const edge of index.getOutgoingEdges(queue[i])) visit(edge.target)
    }
  }
  // Reuse canonical path order for both the groups and their members.
  const groups: string[][] = []
  for (const { id } of nodes) {
    const group = membership.get(id)!
    if (!group.length) groups.push(group)
    group.push(id)
  }
  return groups
}

export const strongComponents = (index: GraphIndex) => partition(index, true)
export const weakComponents = (index: GraphIndex) => partition(index, false)

// One return path per SCC. Total retained length is bounded by V + group count.
function witness(index: GraphIndex, members: Set<string>, start: string) {
  const parent = new Map<string, string>()
  const queue = [start]
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]
    for (const { target } of index.getOutgoingEdges(id)) {
      if (!members.has(target)) continue
      if (target === start) {
        if (id === start && members.size > 1) continue
        const path = [start, id]
        let current = id
        while (current !== start) {
          current = parent.get(current)!
          path.push(current)
        }
        return path.reverse()
      }
      if (!parent.has(target)) {
        parent.set(target, id)
        queue.push(target)
      }
    }
  }
  throw Error('Missing circular path')
}

export function circularGroups(index: GraphIndex) {
  return strongComponents(index).filter(ids => ids.length > 1 || index.hasEdge(ids[0], ids[0])).map(ids => {
    const members = new Set(ids)
    let internal = 0
    for (const id of ids) {
      for (const edge of index.getOutgoingEdges(id)) if (members.has(edge.target)) internal++
    }
    return { id: JSON.stringify(ids), members: ids, size: ids.length, internal, cycle: witness(index, members, ids[0]) }
  })
}
