import type { GitHubRepositoryDetails } from '../../types/repository'
import type { RepositoryTree, TreeNode } from '../../types/repositoryTree'
import { fileEligibility, sourceLimit } from '../../utils/fileEligibility.ts'
import { parseGitHubUrl } from '../../utils/githubUrl.ts'

const messages = {
  archive: 'Cannot read this ZIP entry. Check its format, size and integrity.',
  missingBlob: 'This file is unavailable. Refresh the tree and check public access.',
  tooLarge: 'The file exceeds the source preview byte limit.',
  sizeMismatch: 'The response size does not match this tree entry. Refresh the tree and try again.',
  binary: 'The file contains binary data or unsupported text. Only UTF-8 text is available.',
  lfs: 'This is a Git LFS pointer. The large file is unavailable in this preview.',
  missingTree: 'The repository or branch is unavailable. Check public access and refresh metadata.',
  branch: 'The default branch is missing or unavailable. Refresh repository metadata and try again.',
  empty: 'GitHub has no tree to show. The repository may be empty or in conflict.',
  oversized: 'The tree response exceeds the 8 MiB browser limit. No tree was loaded.',
  unavailable: 'Repository not found or unavailable. Check the URL and make sure the repository is public.',
  forbidden: 'GitHub restricted access to this repository. Check that it is publicly accessible.',
  limited: "GitHub's request limit has been reached. Please try again after the displayed reset time.",
  network: 'Unable to connect to GitHub. Check your internet connection and try again.',
  timeout: 'GitHub took too long to respond. Please try again.',
  server: 'GitHub is temporarily unavailable. Please try again later.',
  invalid: 'Repository information could not be processed. Please try again.',
  cancelled: 'Request cancelled.',
}

export class GitHubError extends Error {
  readonly code: keyof typeof messages
  readonly retryAt?: number

  constructor(code: keyof typeof messages, retryAt?: number) {
    super(messages[code])
    this.code = code
    this.retryAt = retryAt
  }
}

function integer(value: string | null) {
  return value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null
}

export function readLimits(headers: Headers) {
  const limit = integer(headers.get('X-RateLimit-Limit'))
  const remaining = integer(headers.get('X-RateLimit-Remaining'))
  const reset = integer(headers.get('X-RateLimit-Reset'))
  const retry = headers.get('Retry-After')
  const seconds = integer(retry)
  const time = seconds !== null ? Date.now() + seconds * 1000 : Date.parse(retry ?? '')
  return {
    limit, remaining,
    resetAt: reset !== null && reset <= 8640000000000 ? reset * 1000 : null,
    retryAt: Number.isFinite(new Date(time).getTime()) ? time : null,
  }
}

export type Limits = ReturnType<typeof readLimits>

export function nextAttempt(limits: Limits) {
  const now = Date.now()
  const useReset = limits.remaining === 0 || (limits.remaining === null && !limits.retryAt)
  const until = Math.max(limits.retryAt ?? 0, useReset ? limits.resetAt ?? 0 : 0)
  return until > now ? until : now + 60_000
}

let blockedUntil = 0
let latest: Limits | undefined
let unknownBudget = 5
export const reserve = 5
const listeners = new Set<() => void>()
export function subscribeLimits(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function sharedLimits() {
  if (latest?.resetAt && latest.resetAt <= Date.now()) latest = undefined
  return latest
}

export function analysisCapacity() {
  const remaining = sharedLimits()?.remaining
  return quotaError() ? 0 : remaining == null ? unknownBudget : Math.max(0, remaining - reserve)
}

export function quotaError() {
  if (blockedUntil > Date.now()) return new GitHubError('limited', blockedUntil)
}

async function readJson(response: Response, maxBytes: number) {
  const reader = response.body?.getReader()
  if (!reader) throw new GitHubError('invalid')
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maxBytes) {
      void reader.cancel().catch(() => {})
      throw new GitHubError('oversized')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}

export function getRepository(url: string, signal: AbortSignal) {
  return request(url, signal, {}, async response => await response.json() as unknown)
}

export async function getTree(url: string, branch: string | null, signal: AbortSignal) {
  if (!branch || branch.length > 1024 || branch.includes('..') ||
      branch.split('/').some(part => !part || part.startsWith('.') || part.endsWith('.')) ||
      /[\s\\~^:?*[\p{Cc}]/u.test(branch)) throw new GitHubError('branch')
  return request(url, signal, { branch }, response => readJson(response, 8 * 1024 ** 2))
}

export function validSelection(repo: GitHubRepositoryDetails, tree: RepositoryTree, node: TreeNode) {
  const parsed = parseGitHubUrl(repo.url)
  return parsed.ok && parsed.identity.owner === repo.owner && parsed.identity.name === repo.name &&
    repo.private === false && repo.visibility === 'public' && repo.id === tree.repositoryId &&
    repo.owner === tree.owner && repo.name === tree.repositoryName && repo.defaultBranch === tree.branch &&
    typeof tree.treeSha === 'string' && /^[a-f0-9]{40}$/i.test(tree.treeSha) && tree.nodes.includes(node)
}

export async function getBlob(repo: GitHubRepositoryDetails, tree: RepositoryTree, node: TreeNode, signal: AbortSignal) {
  if (!validSelection(repo, tree, node) || !fileEligibility(node).eligible || !node.sha || node.size === null) {
    throw new GitHubError('invalid')
  }
  const size = node.size
  return request(repo.url, signal, { blob: node.sha }, response => readSource(response, size, signal))
}

async function readSource(response: Response, expected: number, signal: AbortSignal) {
  const reader = response.body?.getReader()
  if (!reader) throw new GitHubError('invalid')
  const declared = integer(response.headers.get('Content-Length'))
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  function decode(chunk?: Uint8Array) {
    try {
      return decoder.decode(chunk, { stream: chunk !== undefined })
    } catch {
      throw new GitHubError('binary')
    }
  }
  let bytes = 0
  let text = ''
  try {
    if (declared !== null && declared > sourceLimit) throw new GitHubError('tooLarge')
    while (true) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      bytes += value.byteLength
      if (bytes > sourceLimit) throw new GitHubError('tooLarge')
      if (bytes > expected) throw new GitHubError('sizeMismatch')
      text += decode(value)
    }
    text += decode()
    if (bytes !== expected) throw new GitHubError('sizeMismatch')
    return validateText(text, bytes)
  } catch (error) {
    void reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
}

type Endpoint = { branch?: string; blob?: never } | { blob: string; branch?: never }

async function request<T>(url: string, signal: AbortSignal, { branch, blob }: Endpoint,
  read: (response: Response) => Promise<T>) {
  const blocked = quotaError()
  if (blocked) throw blocked
  const parsed = parseGitHubUrl(url)
  if (!parsed.ok) throw new GitHubError('invalid')
  const { owner, name } = parsed.identity
  const path = encodeURIComponent(owner) + '/' + encodeURIComponent(name)
    + (blob ? '/git/blobs/' + blob : branch ? '/git/trees/' + encodeURIComponent(branch) + '?recursive=1' : '')
  try {
    // Reserve at dispatch, including requests that time out or return no quota headers.
    const previous = sharedLimits()
    if (previous?.remaining != null) latest = { ...previous, remaining: Math.max(0, previous.remaining - 1) }
    else if (blob) unknownBudget = Math.max(0, unknownBudget - 1)
    const response = await fetch('https://api.github.com/repos/' + path, {
      signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Accept: blob ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' },
    })
    if (signal.aborted) throw new GitHubError('cancelled')
    const limits = readLimits(response.headers)
    if (limits.remaining !== null) {
      unknownBudget = 5
      const ceiling = latest?.resetAt === limits.resetAt ? latest?.remaining : null
      latest = { ...limits, remaining: Math.min(ceiling ?? Infinity, limits.remaining) }
    }
    const status = response.status
    if (limits.remaining === 0 || (limits.retryAt ?? 0) > Date.now()) blockedUntil = Math.max(blockedUntil, nextAttempt(limits))
    if (branch && status === 409) throw new GitHubError('empty')
    if (branch && status === 404) throw new GitHubError('missingTree')
    if (branch && status === 422) throw new GitHubError('branch')
    if (blob && status === 404) throw new GitHubError('missingBlob')
    if (status === 404) throw new GitHubError('unavailable')
    if (status === 403 || status === 429) {
      const body: unknown = await readJson(response, 65536).catch(() => null)
      const limited = body && typeof body === 'object' && 'message' in body &&
        typeof body.message === 'string' && /rate limit/i.test(body.message)
      if (status === 429 || limited || limits.remaining === 0 || limits.retryAt !== null) {
        blockedUntil = Math.max(blockedUntil, nextAttempt(limits))
        throw new GitHubError('limited', blockedUntil)
      }
      throw new GitHubError('forbidden')
    }
    if (status >= 500) throw new GitHubError('server')
    if (status !== 200) throw new GitHubError('invalid')
    const data = await read(response)
    return { data, limits }
  } catch (error) {
    if (signal.aborted) throw new GitHubError('cancelled')
    if (error instanceof GitHubError) throw error
    throw new GitHubError(error instanceof SyntaxError ? 'invalid' : 'network')
  } finally {
    for (const listener of listeners) listener()
  }
}

export function validateText(text: string, bytes: number) {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 32 && code !== 9 && code !== 10 && code !== 12 && code !== 13) throw new GitHubError('binary')
  }
  if (/^\uFEFF?version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\n/.test(text)) throw new GitHubError('lfs')
  return { text, bytes }
}
