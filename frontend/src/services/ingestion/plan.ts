import type { SourceRun } from '../../types/analysis'
import type { TreeNode } from '../../types/repositoryTree'
import { fileEligibility } from '../../utils/fileEligibility.ts'
import { ingestionLimits } from './ingestionLimits.ts'
import { languageFor } from '../analysis/parsing/languageRegistry.ts'
import { analysisCapacity } from '../github/githubClient.ts'
import type { CachedReference } from '../github/sourceService'
import type { RepositoryProvider } from './repositoryProvider'

export interface Reference extends Pick<CachedReference, 'path' | 'blobSha' | 'sizeBytes' | 'extension' | 'inferredLanguage'> {
  cached?: CachedReference
  node?: TreeNode
}

export function planRepository(provider: RepositoryProvider, cache: CachedReference[], scope = '', prior?: SourceRun, requestLimit = Infinity) {
  const { tree, kind } = provider
  const resume = prior?.scope === scope && prior.repositoryId === tree.repositoryId && prior.treeSha === tree.treeSha
    ? prior : undefined
  const done = new Set(resume?.files.map(file => file.path))
  const cached = new Map(cache.filter(ref => ref.repositoryId === tree.repositoryId && ref.treeSha === tree.treeSha)
    .map(ref => [ref.path, ref]))
  const candidates = new Map<string, Reference & { rank: number }>()
  let supported = 0, bytes = 0, hits = 0
  for (const node of tree.nodes) {
    const { path, size, sha, extension } = node
    if (size === null || done.has(path) || candidates.has(path) || (scope && !path.startsWith(scope + '/'))) continue
    const check = fileEligibility(node)
    if (!check.eligible) continue
    const ref = cached.get(path)
    const hit = ref && ref.blobSha === sha && ref.sizeBytes === size ? ref : undefined
    const grammar = !!languageFor(path)
    hits += Number(!!hit)
    supported += Number(grammar)
    bytes += size
    const rank = (hit ? 0 : 8) + (grammar ? 0 : 4) + (check.category === 'source' ? 0 : 2) +
      Number(!/(^|\/)(src|lib|app|packages)\//i.test(path))
    candidates.set(path, { path, node, cached: hit, rank, blobSha: sha, sizeBytes: size,
      inferredLanguage: check.inferredLanguage, extension })
  }
  const capacity = kind === 'github' ? Math.min(analysisCapacity(), requestLimit) : Infinity
  const queue: Reference[] = []
  let reserved = resume?.reservedBytes ?? 0, requests = 0
  for (const ref of [...candidates.values()].sort((a, b) => a.rank - b.rank || (a.path < b.path ? -1 : 1))) {
    if (reserved + ref.sizeBytes > ingestionLimits.bytes || queue.length + done.size >= ingestionLimits.files) continue
    if (!ref.cached && kind === 'github') {
      if (requests >= capacity) continue
      requests++
    }
    reserved += ref.sizeBytes
    queue.push(ref)
  }
  const needed = kind === 'github' ? candidates.size - hits : 0
  return { queue, scope, resume, capacity, needed, requests, hits, bytes, supported,
    remaining: candidates.size, limited: needed > capacity }
}
