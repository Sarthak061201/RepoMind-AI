import { cacheFileLimit, type CachedReference } from '../github/sourceService.ts'
import { aggregateBytes, sourceLimit } from '../../utils/fileEligibility.ts'

export function analysisQueue(references: CachedReference[]) {
  const pending = new Map<string, CachedReference>()
  let bytes = 0
  for (const ref of references) {
    if (pending.size >= cacheFileLimit) break
    if (pending.has(ref.path) || ref.sizeBytes > sourceLimit || bytes + ref.sizeBytes > aggregateBytes) continue
    pending.set(ref.path, ref)
    bytes += ref.sizeBytes
  }
  return [...pending.values()]
}
