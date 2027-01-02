import { parseGitHubUrl } from '../../utils/githubUrl.ts'

const messages = {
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

export async function getRepository(url: string, signal: AbortSignal) {
  const parsed = parseGitHubUrl(url)
  if (!parsed.ok) throw new GitHubError('invalid')
  const { owner, name } = parsed.identity
  const path = encodeURIComponent(owner) + '/' + encodeURIComponent(name)
  try {
    const response = await fetch('https://api.github.com/repos/' + path, {
      signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' },
    })
    const limits = readLimits(response.headers)
    const status = response.status
    if (status === 404) throw new GitHubError('unavailable')
    if (status === 403 || status === 429) {
      const body: unknown = await response.json().catch(() => null)
      const limited = body && typeof body === 'object' && 'message' in body &&
        typeof body.message === 'string' && /rate limit/i.test(body.message)
      if (status === 429 || limited || limits.remaining === 0 || limits.retryAt !== null) {
        throw new GitHubError('limited', nextAttempt(limits))
      }
      throw new GitHubError('forbidden')
    }
    if (status >= 500) throw new GitHubError('server')
    if (status !== 200) throw new GitHubError('invalid')
    const data: unknown = await response.json()
    return { data, limits }
  } catch (error) {
    if (signal.aborted) throw new GitHubError('cancelled')
    if (error instanceof GitHubError) throw error
    throw new GitHubError(error instanceof SyntaxError ? 'invalid' : 'network')
  }
}
