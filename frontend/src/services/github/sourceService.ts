import type { GitHubRepositoryDetails } from '../../types/repository'
import type { RepositoryTree, TreeNode } from '../../types/repositoryTree'
import type { SourceFile } from '../../types/source'
import { aggregateBytes, fileEligibility } from '../../utils/fileEligibility.ts'
import { fileType } from '../../utils/fileType.ts'
import { githubProvider, type RepositoryProvider } from '../ingestion/repositoryProvider.ts'
import { GitHubError, type Limits } from './githubClient.ts'

type Selection =
  | { status: 'idle'; node?: undefined }
  | { status: 'loading' | 'cancelled' | 'expired'; node: TreeNode }
  | { status: 'success'; node: TreeNode; file: SourceFile; cached: boolean }
  | { status: 'blocked'; node: TreeNode; message: string }
  | { status: 'error'; node: TreeNode; error: GitHubError }

export type SourceState = Selection & { files: number; bytes: number }

function countLines(text: string) {
  let lines = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n' || (text[i] === '\r' && text[i + 1] !== '\n')) lines++
  }
  return lines + Number(!!text && !/[\r\n]$/.test(text))
}

export const cacheFileLimit = 30
export interface CachedReference {
  repositoryId: RepositoryTree['repositoryId']
  treeSha: string | null
  blobSha: string | null
  key: string
  path: string
  fetchedAt: string
  sizeBytes: number
  extension: string | null
  inferredLanguage: string | null
}

// A workspace owns one source service per tree snapshot.
export function createSourceService(repo: GitHubRepositoryDetails | RepositoryProvider, tree: RepositoryTree,
  update: (state: SourceState) => void, quota: (limits: Limits | null) => void,
  { maxFiles = cacheFileLimit, maxBytes = 10 * 1024 ** 2, lifetime = 300_000, timeout = 20_000 } = {}) {
  const provider = 'kind' in repo ? repo : githubProvider(repo, tree)
  const cache = new Map<string, SourceFile>()
  let bytes = 0
  let selection: Selection = { status: 'idle' }
  let expiry: ReturnType<typeof setTimeout> | undefined
  let active: { controller: AbortController; timer: ReturnType<typeof setTimeout> } | undefined

  function publish(next: Selection) {
    selection = next
    update({ ...next, files: cache.size, bytes })
  }

  function trim(reserve = 0) {
    clearTimeout(expiry)
    let next = Infinity
    for (const [key, file] of cache) {
      const remaining = Date.parse(file.fetchedAt) + lifetime - Date.now()
      if (remaining <= 0 || cache.size > maxFiles || bytes > maxBytes || bytes + reserve > aggregateBytes) {
        cache.delete(key)
        bytes -= file.sizeBytes
      } else next = Math.min(next, remaining)
    }
    if (Number.isFinite(next)) expiry = setTimeout(refreshCache, next)
  }

  function stop() {
    if (!active) return
    clearTimeout(active.timer)
    active.controller.abort()
    active = undefined
  }

  function close() {
    stop()
    publish({ status: 'idle' })
  }

  function dispose() {
    stop()
    clearTimeout(expiry)
    provider.dispose()
    cache.clear()
    bytes = 0
    selection = { status: 'idle' }
  }

  function cancel() {
    if (selection.status !== 'loading') return
    stop()
    publish({ status: 'cancelled', node: selection.node })
  }

  async function select(node: TreeNode, cacheOnly = false) {
    if (active && selection.node === node) return
    stop()
    if (provider.tree !== tree || !provider.accepts(node)) {
      publish({ status: 'blocked', node, message: 'Select a file from the current repository tree.' })
      return
    }
    const check = fileEligibility(node)
    if (!check.eligible || node.size === null) {
      publish({ status: 'blocked', node, message: check.displayMessage })
      return
    }
    const key = JSON.stringify([tree.repositoryId, tree.treeSha, node.path, node.sha])
    trim()
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      publish({ status: 'success', node, file: hit, cached: true })
      return
    }
    if (cacheOnly) {
      publish({ status: 'expired', node })
      return
    }
    trim(node.size)
    const controller = new AbortController()
    const timer = setTimeout(() => {
      stop()
      publish({ status: 'error', node, error: new GitHubError(node.local ? 'archive' : 'timeout') })
    }, timeout)
    active = { controller, timer }
    const { signal } = controller
    publish({ status: 'loading', node })
    quota(null)
    try {
      const { data, limits } = await provider.read(node, signal)
      if (signal.aborted) return
      quota(limits)
      const file: SourceFile = {
        repositoryId: tree.repositoryId, repositoryOwner: tree.owner, repositoryName: tree.repositoryName,
        treeSha: tree.treeSha, blobSha: node.sha, path: node.path, name: node.name,
        extension: fileType(node.name).extension, inferredLanguage: check.inferredLanguage,
        content: data.text, sizeBytes: data.bytes, lineCount: countLines(data.text),
        encoding: 'UTF-8', fetchedAt: new Date().toISOString(),
      }
      if (file.sizeBytes <= maxBytes) {
        cache.set(key, file)
        bytes += file.sizeBytes
        trim()
      }
      publish({ status: 'success', node, file, cached: false })
    } catch (cause) {
      if (signal.aborted) return
      const error = cause instanceof GitHubError ? cause : new GitHubError(node.local ? 'archive' : 'invalid')
      if (['tooLarge', 'binary', 'lfs'].includes(error.code)) {
        publish({ status: 'blocked', node, message: error.message })
      } else publish({ status: 'error', node, error })
    } finally {
      clearTimeout(timer)
      if (active?.controller === controller) active = undefined
    }
  }

  function refreshCache() {
    const before = cache.size
    trim()
    if (cache.size !== before) publish(selection.status === 'success' && ![...cache.values()].includes(selection.file)
      ? { status: 'expired', node: selection.node } : selection)
  }

  function list(): CachedReference[] {
    refreshCache()
    return references()
  }

  function references(): CachedReference[] {
    return Array.from(cache, ([key, { blobSha, path, fetchedAt, sizeBytes, extension, inferredLanguage }]) =>
      ({ repositoryId: tree.repositoryId, treeSha: tree.treeSha, key, blobSha, path, fetchedAt, sizeBytes, extension, inferredLanguage }))
  }

  function read(ref: CachedReference) {
    refreshCache()
    if (ref.repositoryId !== tree.repositoryId || ref.treeSha !== tree.treeSha) return
    const file = cache.get(ref.key)
    if (file && file.blobSha === ref.blobSha && file.path === ref.path && file.fetchedAt === ref.fetchedAt) return file.content
  }

  return { provider, references, select, close, cancel, dispose, list, read }
}
