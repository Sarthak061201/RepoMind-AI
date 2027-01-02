import { appConfig } from '../config/app.config.ts'
import type { GitHubRepositoryDetails } from '../types/repository'
import type { RepositoryTree, TreeNode } from '../types/repositoryTree'
import { GitHubError } from '../services/github/githubClient.ts'
import { fileType } from './fileType.ts'

interface GitEntry {
  path: string
  type: 'tree' | 'blob' | 'commit'
  mode: string
  sha: string
  size?: number
}

const modes = new Map<string, TreeNode['type']>([
  ['tree:040000', 'directory'], ['blob:100644', 'file'], ['blob:100755', 'file'],
  ['blob:120000', 'symlink'], ['commit:160000', 'submodule'],
])

function sha(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value)
}

function valid(entry: unknown): entry is GitEntry {
  if (!entry || typeof entry !== 'object') return false
  const e = entry as Partial<GitEntry>
  return typeof e.path === 'string' && e.path.length > 0 &&
    !/^[a-z]:|[\\\p{Cc}\p{Bidi_Control}]/iu.test(e.path) &&
    !e.path.split('/').some(part => !part || part === '.' || part === '..') &&
    typeof e.mode === 'string' && typeof e.type === 'string' && modes.has(e.type + ':' + e.mode) &&
    sha(e.sha) && (e.size === undefined || (Number.isSafeInteger(e.size) && e.size >= 0))
}

const collator = new Intl.Collator('en', { numeric: true })
function compare(a: TreeNode, b: TreeNode) {
  return Number(b.type === 'directory') - Number(a.type === 'directory') ||
    collator.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
}

export async function buildFileTree(data: unknown, repo: GitHubRepositoryDetails, signal: AbortSignal,
  fileLimit = appConfig.limits.maxRepositoryFiles): Promise<RepositoryTree> {
  if (!repo.defaultBranch || !data || typeof data !== 'object' || !('sha' in data) || !sha(data.sha) ||
      !('tree' in data) || !Array.isArray(data.tree) || !('truncated' in data) || typeof data.truncated !== 'boolean') {
    throw new GitHubError('invalid')
  }
  return assembleTree(data.tree, {
    repositoryId: repo.id, owner: repo.owner, repositoryName: repo.name, branch: repo.defaultBranch,
    treeSha: data.sha, truncated: data.truncated,
  }, signal, fileLimit)
}

export interface LocalEntry { path: string; directory: boolean; size: number }

export async function assembleTree(entries: unknown[],
  identity: Pick<RepositoryTree, 'repositoryId' | 'owner' | 'repositoryName' | 'branch' | 'treeSha' | 'truncated'>,
  signal: AbortSignal, fileLimit: number): Promise<RepositoryTree> {
  const local = identity.treeSha === null
  const rootNodes: TreeNode[] = []
  const byPath = new Map<string, TreeNode>()
  const extensions = new Map<string, number>()
  let pathChars = 0, totalFiles = 0, totalDirectories = 0, symlinks = 0, submodules = 0
  let totalKnownBytes = 0, unknownSizeFiles = 0, maxDirectoryDepth = 0
  let skippedEntries = 0, localLimit = false, malformed = 0
  const explicit = new Set<string>()

  for (let i = 0; i < entries.length; i++) {
    if (i && i % 500 === 0) await new Promise(resolve => setTimeout(resolve, 0))
    signal.throwIfAborted()
    const raw = entries[i]
    if (i >= 100_000) {
      localLimit = true
      skippedEntries += entries.length - i
      break
    }
    // Bound path splitting even for a single pathological entry.
    if (raw && typeof raw === 'object' && 'path' in raw &&
        typeof raw.path === 'string' && raw.path.length > 4096) {
      localLimit = true
      skippedEntries++
      continue
    }
    if (!local && !valid(raw)) {
      malformed++
      continue
    }
    const entry = raw as GitEntry | LocalEntry
    const parts = entry.path.split('/')
    const type = local ? ((entry as LocalEntry).directory ? 'directory' : 'file') :
      modes.get((entry as GitEntry).type + ':' + (entry as GitEntry).mode)!
    if (parts.length > 64 || (type === 'file' && totalFiles >= fileLimit)) {
      localLimit = true
      skippedEntries++
      continue
    }

    // Check the entire chain before adding inferred parents. First compatible entry wins.
    let path = '', added = 0, chars = 0, conflict = false
    for (const part of parts) {
      path = path ? path + '/' + part : part
      const prior = byPath.get(path)
      if (!prior) {
        added++
        chars += path.length
      } else if (prior.type !== 'directory' || (path === entry.path && (explicit.has(path) || type !== 'directory'))) {
        conflict = true
        break
      }
    }
    if (conflict) {
      malformed++
      continue
    }
    if (byPath.size + added > 4000 || pathChars + chars > 1_000_000) {
      localLimit = true
      skippedEntries++
      continue
    }
    pathChars += chars
    let parentPath = ''
    let siblings = rootNodes
    for (const [depth, name] of parts.entries()) {
      path = parentPath ? parentPath + '/' + name : name
      const leaf = path === entry.path
      let node = byPath.get(path)
      if (!node) {
        const kind = leaf ? type : 'directory'
        node = {
          id: path, path, parentPath: parentPath || null, name, type: kind, depth, children: [],
          ...(local && { local: true as const }), sha: null, mode: null, language: null, size: kind === 'file' ? entry.size ?? null : null,
          ...(kind === 'file' ? fileType(name) : { extension: null, inferredType: null }),
        }
        siblings.push(node)
        byPath.set(path, node)
        if (kind === 'directory') {
          totalDirectories++
          maxDirectoryDepth = Math.max(maxDirectoryDepth, depth + 1)
        } else if (kind === 'symlink') symlinks++
        else if (kind === 'submodule') submodules++
        else {
          totalFiles++
          if (node.size === null) unknownSizeFiles++
          else totalKnownBytes += node.size
          if (node.extension) extensions.set(node.extension, (extensions.get(node.extension) ?? 0) + 1)
        }
      }
      if (leaf) {
        explicit.add(path)
        if (!local && 'sha' in entry) {
          node.sha = entry.sha
          node.mode = entry.mode
        }
      }
      parentPath = path
      siblings = node.children
    }
  }
  rootNodes.sort(compare)
  const nodes: TreeNode[] = []
  const stack = [...rootNodes].reverse()
  while (stack.length) {
    const node = stack.pop()!
    nodes.push(node)
    node.children.sort(compare)
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i])
  }
  const warnings: string[] = []
  if (identity.truncated) warnings.push('GitHub truncated this tree. Additional paths may exist.')
  if (localLimit) warnings.push('Local preview limits were reached. Some paths were omitted.')
  if (malformed) warnings.push('Skipped ' + malformed + ' unsafe, unsupported, duplicate or conflicting entries.')
  return {
    ...identity, commitSha: null, fetchedAt: new Date().toISOString(), rootNodes, nodes,
    totalFiles, totalDirectories, symlinks, submodules, totalKnownBytes, unknownSizeFiles, maxDirectoryDepth,
    extensions: [...extensions].sort(([a, x], [b, y]) => y - x || collator.compare(a, b)),
    skippedEntries: skippedEntries + malformed, localLimit,
    partial: warnings.length > 0, warnings,
  }
}

export const pageSize = 100

// Preorder makes it possible to reveal ancestors without searching each path repeatedly.
export function visibleNodes(nodes: TreeNode[], expanded: Set<string>, query: string) {
  const term = query.trim().toLowerCase()
  if (term) {
    const matches = new Set<string>()
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i]
      if (matches.has(node.path) || node.path.toLowerCase().includes(term)) {
        matches.add(node.path)
        if (node.parentPath) matches.add(node.parentPath)
      }
    }
    return nodes.filter(node => matches.has(node.path))
  }
  let depth = 0
  return nodes.filter(node => {
    if (node.depth > depth) return false
    depth = node.depth + Number(expanded.has(node.path))
    return true
  })
}

export function treePage(nodes: TreeNode[], page: number) {
  return nodes.slice(page * pageSize, (page + 1) * pageSize)
}
