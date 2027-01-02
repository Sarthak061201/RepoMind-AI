import type { RepositoryTree } from '../../../types/repositoryTree'
import type { Occurrence, Resolution, ResolutionStatus } from '../../../types/dependencies'

const extensions = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts', '.json']
const result = (status: ResolutionStatus, reason: string, target: string | null = null): Resolution =>
  ({ status, reason, target })

export function createResolver(tree: RepositoryTree) {
  const files = new Set<string>()
  const roots = new Set<string>()
  for (const node of tree.nodes) {
    if (node.type !== 'file') continue
    files.add(node.path)
    roots.add(node.path.split('/')[0])
  }

  function match(paths: string[], external = false) {
    const hits = [...new Set(paths.filter(path => files.has(path)))]
    if (hits.length === 1) return result('internal', 'Unique path in the available tree', hits[0])
    if (hits.length > 1) return result('ambiguous', 'Multiple matching files in the tree')
    if (external) return result('external', 'Possible package or standard library module')
    return result('unresolved', tree.partial ? 'No match in the partial tree' : 'No matching repository file')
  }

  function resolve(source: string, occurrence: Occurrence): Resolution {
    const spec = occurrence.specifier
    if (spec === null) return result('non-literal', 'Computed module expression')
    if (!spec || /[\\:?#%\p{Cc}\p{Bidi_Control}]/u.test(spec) || spec.startsWith('/'))
      return result('unsupported', 'Empty, escaped, absolute or special specifier')
    const base = source.split('/').slice(0, -1)
    const escape = () => result('unsupported', 'Relative path escapes repository root')
    if (occurrence.kind === 'python' || occurrence.kind === 'from') {
      const dots = spec.match(/^\.+/)?.[0].length ?? 0
      if (dots > base.length + 1) return escape()
      const child = occurrence.names[0]?.split(' as ')[0]
      const rest = spec.slice(dots) || (child && child !== '*' ? child : '')
      const parts = rest ? rest.split('.') : []
      if (parts.some(p => !/^[_\p{ID_Start}][_\p{ID_Continue}]*$/u.test(p)))
        return result('unsupported', 'Unsupported Python module syntax')
      const prefix = dots ? base.slice(0, base.length - dots + 1) : []
      const path = [...prefix, ...parts].join('/')
      if (!parts.length) {
        if (child !== '*') return result('unsupported', 'Missing relative module name')
        const entry = path ? path + '/__init__' : '__init__'
        return match([entry + '.py', entry + '.pyi'])
      }
      const paths = [path + '.py', path + '.pyi', path + '/__init__.py', path + '/__init__.pyi']
      const root = parts[0]
      return match(paths, !dots && !tree.partial && !roots.has(root) && !roots.has(root + '.py') && !roots.has(root + '.pyi'))
    }
    if (!/^\.{1,2}(?:\/|$)/.test(spec)) {
      if (!/^(?:@[\w.-]+\/)?[a-zA-Z0-9_][\w.-]*(?:\/[\w.-]+)*$/.test(spec) ||
          spec.split('/').some(p => p === '.' || p === '..')) return result('unsupported', 'Unknown alias or module format')
      return result('external', 'Bare specifier, possibly a package or alias')
    }
    for (const part of spec.split('/')) {
      if (!part || part === '.') continue
      if (part === '..') {
        if (!base.length) return escape()
        base.pop()
      } else base.push(part)
    }
    const path = base.join('/')
    const directory = /(?:^|\/)\.{0,2}$/.test(spec)
    const paths = directory ? [] : [path]
    if (!directory && !base.at(-1)?.includes('.')) {
      for (const ext of extensions) paths.push(path + ext)
    }
    if (directory || !base.at(-1)?.includes('.')) {
      for (const ext of extensions) paths.push((path ? path + '/' : '') + 'index' + ext)
    }
    return match(paths)
  }
  return resolve
}
