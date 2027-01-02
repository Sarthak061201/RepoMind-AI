import { symbolLimits } from '../../../types/symbols.ts'
import type { CodeSymbol, FileSymbolResult, SymbolFile, WorkspaceSymbolIndex } from '../../../types/symbols'

export function symbolId(file: SymbolFile, kind: string, qualified: string, offset: number) {
  return JSON.stringify([file.repositoryId, file.treeSha, file.blobSha, file.path, kind, qualified, offset])
}

export function sameFile(a: SymbolFile, b: SymbolFile) {
  return a.repositoryId === b.repositoryId && a.treeSha === b.treeSha && a.path === b.path && a.blobSha === b.blobSha
}

export function validName(name: unknown): name is string {
  return typeof name === 'string' && name.length > 0 && name.length <= symbolLimits.name &&
    /^#?[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u.test(name)
}

export function buildIndex(files: { symbols: FileSymbolResult }[]) {
  const index: WorkspaceSymbolIndex = { items: [], counts: Object.create(null), files: 0, partial: 0, failed: 0, durationMs: 0 }
  for (const { symbols } of files) {
    if (symbols.status === 'failed') index.failed++
    if (!('items' in symbols)) continue
    if (symbols.items.length) index.files++
    if (symbols.status === 'partial') index.partial++
    index.durationMs += symbols.durationMs
    for (const item of symbols.items) {
      index.items.push(item)
      index.counts[item.kind] = (index.counts[item.kind] ?? 0) + 1
    }
  }
  return index
}

export const groups = {
  Functions: ['function'], Classes: ['class'], Methods: ['method', 'getter', 'setter'],
  Interfaces: ['interface'], Types: ['type'], Constructors: ['constructor'],
  Other: ['signature', 'namespace', 'enum', 'object'],
}

export function matches(item: CodeSymbol, query: string, filter: keyof typeof groups | 'All symbols') {
  if (filter !== 'All symbols' && !groups[filter].includes(item.kind)) return false
  const text = query.trim().toLowerCase()
  return !text || [item.qualifiedName, item.kind, item.path].some(value => value.toLowerCase().includes(text))
}
