import { parseGitHubUrl } from '../../utils/githubUrl.ts'

const messages = {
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
  return request(url, signal)
}

export async function getTree(url: string, branch: string | null, signal: AbortSignal) {
  if (!branch || branch.length > 1024 || branch.includes('..') ||
      branch.split('/').some(part => !part || part.startsWith('.') || part.endsWith('.')) ||
      /[\s\\~^:?*[\p{Cc}]/u.test(branch)) throw new GitHubError('branch')
  return request(url, signal, branch)
}

async function request(url: string, signal: AbortSignal, branch?: string) {
  const blocked = quotaError()
  if (blocked) throw blocked
  const parsed = parseGitHubUrl(url)
  if (!parsed.ok) throw new GitHubError('invalid')
  const { owner, name } = parsed.identity
  const path = encodeURIComponent(owner) + '/' + encodeURIComponent(name)
    + (branch ? '/git/trees/' + encodeURIComponent(branch) + '?recursive=1' : '')
  try {
    const response = await fetch('https://api.github.com/repos/' + path, {
      signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' },
    })
    if (signal.aborted) throw new GitHubError('cancelled')
    const limits = readLimits(response.headers)
    const status = response.status
    if (limits.remaining === 0) blockedUntil = nextAttempt(limits)
    if (branch && status === 409) throw new GitHubError('empty')
    if (branch && status === 404) throw new GitHubError('missingTree')
    if (branch && status === 422) throw new GitHubError('branch')
    if (status === 404) throw new GitHubError('unavailable')
    if (status === 403 || status === 429) {
      const body: unknown = await readJson(response, 65536).catch(() => null)
      const limited = body && typeof body === 'object' && 'message' in body &&
        typeof body.message === 'string' && /rate limit/i.test(body.message)
      if (status === 429 || limited || limits.remaining === 0 || limits.retryAt !== null) {
        blockedUntil = nextAttempt(limits)
        throw new GitHubError('limited', blockedUntil)
      }
      throw new GitHubError('forbidden')
    }
    if (status >= 500) throw new GitHubError('server')
    if (status !== 200) throw new GitHubError('invalid')
    const data: unknown = branch ? await readJson(response, 8 * 1024 ** 2) : await response.json()
    return { data, limits }
  } catch (error) {
    if (signal.aborted) throw new GitHubError('cancelled')
    if (error instanceof GitHubError) throw error
    throw new GitHubError(error instanceof SyntaxError ? 'invalid' : 'network')
  }
}
