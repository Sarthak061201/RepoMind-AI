import { buildDependencyIndex } from '../../src/services/analysis/dependencies/index.ts'

export function fixture(paths, pairs, repositoryId = 1) {
  const files = paths.map(path => ({ path, inferredLanguage: 'TypeScript', parsing: { language: 'TypeScript' },
    symbols: { items: [] }, dependencies: { status: 'complete', items: [], durationMs: 0, resolutionMs: 0 } }))
  const byPath = new Map(files.map(f => [f.path, f]))
  for (const [path, target, status = 'internal', kind = 'import', typeOnly = false] of pairs) {
    const { items } = byPath.get(path).dependencies
    items.push({ path, target, status, repositoryId, treeSha: null, id: JSON.stringify([path, items.length]), kind, typeOnly })
  }
  return { repositoryId, treeSha: null, status: 'completed', treePartial: false, partial: false,
    scope: '', files, dependencies: buildDependencyIndex(files), syntax: { unsupported: 0 }, knownTreeFiles: files.length }
}

export function synthetic(n, shape) {
  const paths = Array.from({ length: n }, (_, i) => 'src/file' + String(i).padStart(4, '0') + '.ts')
  const pairs = []
  function add(i, j) { pairs.push([paths[i], paths[j]]) }
  if (shape === 'dense') {
    for (let gap = 1; gap <= Math.min(12, n - 1) && pairs.length < 6000; gap++)
      for (let i = 0; i < n && pairs.length < 6000; i++) add(i, (i + gap) % n)
  } else {
    for (let i = 1; i < n; i++) {
      if (shape === 'disconnected' && i % 5 === 0) continue
      add(shape === 'branch' ? Math.floor((i - 1) / 2) : i - 1, i)
    }
    if (shape === 'cycle') add(n - 1, 0)
  }
  return fixture(paths, pairs)
}
