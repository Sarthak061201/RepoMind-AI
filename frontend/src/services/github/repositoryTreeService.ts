import type { GitHubRepositoryDetails } from '../../types/repository'
import type { RepositoryTree } from '../../types/repositoryTree'
import { buildFileTree } from '../../utils/buildFileTree.ts'
import { getTree, GitHubError, type Limits } from './githubClient.ts'

export interface TreeState {
  status: 'idle' | 'loading' | 'cancelled' | 'error' | 'success'
  tree?: RepositoryTree
  error?: GitHubError
  limits?: Limits | null
  cached?: boolean
}

export function createTreeService(update: (state: TreeState) => void, timeoutMs = 20_000) {
  const cache = new Map<string, RepositoryTree>()
  let current: RepositoryTree | undefined
  let currentKey: string | undefined
  let active: { controller: AbortController; timer: ReturnType<typeof setTimeout> } | undefined

  function stop() {
    if (!active) return
    clearTimeout(active.timer)
    active.controller.abort()
    active = undefined
  }

  function reset(clear = false) {
    stop()
    current = undefined
    currentKey = undefined
    if (clear) cache.clear()
    update({ status: 'idle' })
  }

  function cancel() {
    stop()
    update({ status: 'cancelled', tree: current, limits: null })
  }

  async function load(repo: GitHubRepositoryDetails, refresh = false) {
    const key = JSON.stringify([repo.id, repo.fullName, repo.defaultBranch])
    if (currentKey === key && active) return
    stop()
    if (key !== currentKey) current = undefined
    currentKey = key
    const previous = cache.get(key)
    if (previous && !refresh && Date.now() - Date.parse(previous.fetchedAt) < 120_000) {
      current = previous
      update({ status: 'success', tree: current, cached: true })
      return
    }
    cache.delete(key)
    const controller = new AbortController()
    const timer = setTimeout(() => {
      stop()
      update({ status: 'error', error: new GitHubError('timeout'), tree: current, limits: null })
    }, timeoutMs)
    active = { controller, timer }
    const { signal } = controller
    update({ status: 'loading', tree: current, limits: null })
    try {
      const { data, limits } = await getTree(repo.url, repo.defaultBranch, signal)
      if (signal.aborted) return
      const tree = await buildFileTree(data, repo, signal)
      if (signal.aborted) return
      current = tree
      cache.set(key, tree)
      let retained = 0
      for (const item of cache.values()) retained += item.nodes.length
      for (const [id, item] of cache) {
        if (cache.size <= 3 && retained <= 6000) break
        retained -= item.nodes.length
        cache.delete(id)
      }
      update({ status: 'success', tree, limits })
    } catch (cause) {
      if (signal.aborted) return
      const error = cause instanceof GitHubError ? cause : new GitHubError('invalid')
      update({ status: 'error', error, tree: current, limits: null })
    } finally {
      clearTimeout(timer)
      if (active?.controller === controller) active = undefined
    }
  }

  return { load, stop, reset, cancel }
}
