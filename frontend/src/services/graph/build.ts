import type { SourceRun } from '../../types/analysis'
import type { FileGraph, FileNode, ImportEdge } from '../../types/graph'
import { importLimits } from '../../types/dependencies.ts'
import { fileType } from '../../utils/fileType.ts'

export const maxNodes = 2000 + importLimits.job
export const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

export function buildGraph(run: SourceRun): FileGraph {
  const { repositoryId, treeSha, dependencies: d } = run
  const nodes = new Map<string, FileNode>()
  const edges = new Map<string, ImportEdge>()
  function node(path: string) {
    let value = nodes.get(path)
    if (!value) {
      if (nodes.size >= maxNodes) throw Error('Graph node limit exceeded')
      const label = path.split('/').at(-1)!
      value = { id: JSON.stringify([repositoryId, treeSha, path]), type: 'file', label, filePath: path,
        language: fileType(label).inferredType, analysis: 'referenced-only', symbols: null,
        incoming: 0, outgoing: 0, degree: 0 }
      nodes.set(path, value)
    }
    return value
  }
  for (const file of run.files) {
    const value = node(file.path)
    value.analysis = file.dependencies.status
    value.language = 'language' in file.parsing ? file.parsing.language : file.inferredLanguage
    if ('items' in file.symbols) value.symbols = file.symbols.items.length
  }
  if (d.items.length > importLimits.job) throw Error('Graph evidence limit exceeded')
  for (const item of d.items) {
    if (item.repositoryId !== repositoryId || item.treeSha !== treeSha) throw Error('Snapshot mismatch')
    if (item.status !== 'internal' || !item.target) continue
    const source = nodes.get(item.path)
    if (!source || source.analysis === 'referenced-only') throw Error('Missing importer')
    const target = node(item.target)
    const id = JSON.stringify([repositoryId, treeSha, item.path, item.target])
    let edge = edges.get(id)
    if (!edge) {
      edge = { id, source: source.id, target: target.id, relationship: 'imports',
        occurrences: 0, evidence: [], kinds: [], typeOnlyCount: 0 }
      edges.set(id, edge)
      source.outgoing++
      target.incoming++
      source.degree++
      target.degree++
    }
    edge.occurrences++
    edge.evidence.push(item.id)
    edge.typeOnlyCount += Number(item.typeOnly)
    if (!edge.kinds.includes(item.kind)) edge.kinds.push(item.kind)
  }
  const ordered = [...nodes.values()].sort((a, b) => compare(a.filePath, b.filePath))
  const rank = new Map(ordered.map((n, i) => [n.id, i]))
  const links = [...edges.values()].sort((a, b) => rank.get(a.source)! - rank.get(b.source)! ||
    rank.get(a.target)! - rank.get(b.target)!)
  for (const edge of links) {
    edge.evidence.sort()
    edge.kinds.sort()
  }
  return { snapshot: { repositoryId, treeSha }, nodes: ordered, edges: links, coverage: {
    status: run.status, scope: run.scope ?? null, treePartial: run.treePartial, known: run.knownTreeFiles,
    partial: run.partial || run.treePartial || run.status !== 'completed' || run.scope !== '' ||
      d.scanned < run.knownTreeFiles || !!(d.failed || d.partial || run.syntax.unsupported || nodes.size > run.files.length),
    scanned: d.scanned, incomplete: d.partial, unavailable: d.failed,
    unsupportedFiles: run.syntax.unsupported, counts: { ...d.counts },
  } }
}

export function indexGraph(graph: FileGraph) {
  const nodes = new Map(graph.nodes.map(n => [n.id, n]))
  const paths = new Map(graph.nodes.map(n => [n.filePath, n]))
  const edges = new Map(graph.edges.map(e => [e.id, e]))
  const outgoing = new Map<string, ImportEdge[]>()
  const incoming = new Map<string, ImportEdge[]>()
  for (const n of graph.nodes) {
    outgoing.set(n.id, [])
    incoming.set(n.id, [])
  }
  for (const edge of graph.edges) {
    outgoing.get(edge.source)!.push(edge)
    incoming.get(edge.target)!.push(edge)
  }
  const getOutgoingEdges = (id: string): readonly ImportEdge[] => outgoing.get(id) ?? []
  const getIncomingEdges = (id: string): readonly ImportEdge[] => incoming.get(id) ?? []
  return {
    graph, getNode: (id: string) => nodes.get(id), getNodeByPath: (path: string) => paths.get(path),
    getEdge: (id: string) => edges.get(id), hasNode: (id: string) => nodes.has(id),
    hasEdge: (source: string, target: string) => edges.has(JSON.stringify([graph.snapshot.repositoryId,
      graph.snapshot.treeSha, nodes.get(source)?.filePath, nodes.get(target)?.filePath])),
    getOutgoingEdges, getIncomingEdges,
    getDirectDependencies: (id: string) => getOutgoingEdges(id).map(e => e.target),
    getDirectDependents: (id: string) => getIncomingEdges(id).map(e => e.source),
  }
}

export type GraphIndex = ReturnType<typeof indexGraph>
