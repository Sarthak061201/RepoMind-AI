import type { FileStatistics } from '../../../types/analysis'
import type { RepositoryTree } from '../../../types/repositoryTree'
import type { FileParsingResult } from '../../../types/parsing'
import { importLimits, type Dependency, type DependencyIndex, type Extraction, type FileDependencies } from '../../../types/dependencies.ts'
import { createResolver } from './resolve.ts'

export function dependencyCollector(tree: RepositoryTree, retained: FileStatistics[]) {
  const resolve = createResolver(tree)
  const encoder = new TextEncoder()
  let count = 0, used = 0
  for (const { dependencies } of retained) {
    count += dependencies.items.length
    used += dependencies.bytes
  }
  return function collect(path: string, blobSha: string | null, parsing: FileParsingResult, data?: Extraction): FileDependencies {
    const start = performance.now()
    const items: Dependency[] = []
    let status = data?.status ?? (parsing.status === 'unsupported' ? 'unsupported' : 'skipped')
    let bytes = 0
    if (data && 'language' in parsing) {
      for (const [ordinal, item] of data.items.entries()) {
        if (count >= importLimits.job || used >= importLimits.bytes) { status = 'partial'; break }
        const { repositoryId, treeSha } = tree
        const id = JSON.stringify([repositoryId, treeSha, blobSha, path, item.range.from, ordinal])
        const record = { ...item, ...resolve(path, item), id, path, repositoryId, treeSha, blobSha, language: parsing.language }
        const cost = encoder.encode(JSON.stringify(record)).length + 1
        if (used + cost > importLimits.bytes) { status = 'partial'; break }
        bytes += cost
        used += cost
        count++
        items.push(record)
      }
    }
    return { items, status, bytes, durationMs: data?.durationMs ?? 0, resolutionMs: performance.now() - start }
  }
}

function add<T>(map: Map<string, T>, key: string, create: () => T) {
  let value = map.get(key)
  if (!value) { value = create(); map.set(key, value) }
  return value
}

export function buildDependencyIndex(files: FileStatistics[]): DependencyIndex {
  const index: DependencyIndex = {
    items: [], forward: new Map(), reverse: new Map(), outgoing: new Map(), incoming: new Map(),
    counts: { internal: 0, external: 0, unresolved: 0, ambiguous: 0, unsupported: 0, 'non-literal': 0 },
    scanned: 0, partial: 0, failed: 0, relationships: 0, extractionMs: 0, resolutionMs: 0,
  }
  for (const { dependencies: file } of files) {
    index.scanned += Number(file.status === 'complete' || file.status === 'partial')
    index.partial += Number(file.status === 'partial')
    index.failed += Number(file.status === 'failed' || file.status === 'skipped')
    index.extractionMs += file.durationMs
    index.resolutionMs += file.resolutionMs
    for (const item of file.items) {
      index.items.push(item)
      index.counts[item.status]++
      add(index.outgoing, item.path, () => []).push(item)
      if (!item.target) continue
      add(index.incoming, item.target, () => []).push(item)
      const targets = add(index.forward, item.path, () => new Set<string>())
      if (!targets.has(item.target)) index.relationships++
      targets.add(item.target)
      add(index.reverse, item.target, () => new Set<string>()).add(item.path)
    }
  }
  return index
}
