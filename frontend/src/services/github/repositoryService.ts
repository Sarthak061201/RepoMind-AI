import type { GitHubRepositoryDetails } from '../../types/repository'
import { parseGitHubUrl, type RepositoryIdentity } from '../../utils/githubUrl.ts'
import { getRepository, GitHubError, nextAttempt, type Limits } from './githubClient.ts'

type JsonObject = Record<string, unknown>

function object(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function date(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))
}

function licenseName(license: unknown) {
  if (license === null) return null
  if (!object(license) || !nullableText(license.name)) throw new GitHubError('invalid')
  return license.name
}

// Keep the transport shape private to this adapter.
interface GitHubResponse {
  id: number
  name: string
  full_name: string
  html_url: string
  owner: { login: string; html_url: string }
  private: false
  visibility: 'public'
  description: string | null
  language: string | null
  default_branch: string | null
  topics: string[]
  stargazers_count: number
  forks_count: number
  subscribers_count?: number | null
  open_issues_count: number
  size: number
  license: unknown
  archived: boolean
  disabled: boolean
  fork: boolean
  created_at: string
  updated_at: string
  pushed_at: string | null
}

function validateResponse(data: unknown, identity: RepositoryIdentity): asserts data is GitHubResponse {
  if (!object(data) || !object(data.owner) || typeof data.owner.login !== 'string' ||
      typeof data.name !== 'string' || typeof data.full_name !== 'string' ||
      data.full_name !== data.owner.login + '/' + data.name ||
      data.full_name.toLowerCase() !== identity.identifier.toLowerCase() ||
      data.html_url !== 'https://github.com/' + data.full_name ||
      data.owner.html_url !== 'https://github.com/' + data.owner.login ||
      data.private !== false || data.visibility !== 'public') {
    throw new GitHubError('invalid')
  }
  if (!count(data.id) || !data.id || !count(data.stargazers_count) || !count(data.forks_count) ||
      !count(data.open_issues_count) || !count(data.size) ||
      (data.subscribers_count != null && !count(data.subscribers_count)) ||
      !nullableText(data.description) || !nullableText(data.language) || !nullableText(data.default_branch) ||
      typeof data.archived !== 'boolean' || typeof data.disabled !== 'boolean' || typeof data.fork !== 'boolean' ||
      !date(data.created_at) || !date(data.updated_at) || !(data.pushed_at === null || date(data.pushed_at)) ||
      !Array.isArray(data.topics) || !data.topics.every(topic => typeof topic === 'string')) {
    throw new GitHubError('invalid')
  }
}

function mapRepository(data: GitHubResponse): GitHubRepositoryDetails {
  return {
    id: data.id, owner: data.owner.login, ownerUrl: data.owner.html_url,
    name: data.name, fullName: data.full_name, url: data.html_url,
    description: data.description, primaryLanguage: data.language, defaultBranch: data.default_branch,
    stars: data.stargazers_count, forks: data.forks_count, watchers: data.subscribers_count ?? null,
    openIssuesAndPullRequests: data.open_issues_count, sizeKB: data.size,
    license: licenseName(data.license), visibility: data.visibility, private: data.private,
    archived: data.archived, disabled: data.disabled, fork: data.fork,
    createdAt: data.created_at, updatedAt: data.updated_at, pushedAt: data.pushed_at,
    topics: data.topics, fetchedAt: new Date().toISOString(),
  }
}

export type MetadataState =
  | { status: 'idle' | 'cancelled' }
  | { status: 'loading'; identity: RepositoryIdentity }
  | { status: 'error'; identity: RepositoryIdentity; error: GitHubError }
  | { status: 'success'; details: GitHubRepositoryDetails; limits: Limits | null }

// Quota applies across repositories, even when leaving or clearing the dashboard.
let blockedUntil = 0

export function createRepositoryService(update: (state: MetadataState) => void, timeoutMs = 15_000) {
  const cache = new Map<string, GitHubRepositoryDetails>()
  let active: { key: string; controller: AbortController; timer: ReturnType<typeof setTimeout> } | undefined

  function stop() {
    if (!active) return
    clearTimeout(active.timer)
    active.controller.abort()
    active = undefined
  }

  function reset(clear = false) {
    stop()
    if (clear) cache.clear()
    update({ status: 'idle' })
  }

  function cancel() {
    stop()
    update({ status: 'cancelled' })
  }

  function load(input: string, refresh = false) {
    const parsed = parseGitHubUrl(input)
    if (!parsed.ok) {
      reset()
      return parsed.error
    }
    const { identity } = parsed
    const key = identity.identifier.toLowerCase()
    if (active?.key === key) return
    stop()
    const previous = cache.get(key)
    if (!refresh && previous && Date.now() - Date.parse(previous.fetchedAt) < 300_000) {
      update({ status: 'success', details: previous, limits: null })
      return
    }
    cache.delete(key)
    if (blockedUntil > Date.now()) {
      update({ status: 'error', identity, error: new GitHubError('limited', blockedUntil) })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      stop()
      update({ status: 'error', identity, error: new GitHubError('timeout') })
    }, timeoutMs)
    active = { key, controller, timer }
    update({ status: 'loading', identity })
    void request(identity, key, controller.signal)
  }

  async function request(identity: RepositoryIdentity, key: string, signal: AbortSignal) {
    try {
      const { data, limits } = await getRepository(identity.url, signal)
      if (signal.aborted) return
      if (limits.remaining === 0) blockedUntil = nextAttempt(limits)
      validateResponse(data, identity)
      const details = mapRepository(data)
      if (cache.size >= 20) {
        const oldest = cache.keys().next()
        if (!oldest.done) cache.delete(oldest.value)
      }
      cache.set(key, details)
      update({ status: 'success', details, limits })
    } catch (cause) {
      if (signal.aborted) return
      const error = cause instanceof GitHubError ? cause : new GitHubError('invalid')
      if (error.retryAt) blockedUntil = error.retryAt
      update({ status: 'error', identity, error })
    } finally {
      if (!signal.aborted && active) {
        clearTimeout(active.timer)
        active = undefined
      }
    }
  }

  return { load, reset, cancel, stop }
}
