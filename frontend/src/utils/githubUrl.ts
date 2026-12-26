/** A user-supplied address, independent of retrieved snapshot metadata. */
export interface RepositoryIdentity {
  owner: string
  name: string
  identifier: string
  url: string
}

type Validation = { ok: true; identity: RepositoryIdentity } | { ok: false; error: string }

const hosts = new Set(['github.com', 'www.github.com'])
const siteRoutes = new Set([
  'about', 'account', 'apps', 'collections', 'contact', 'copilot', 'dashboard',
  'enterprise', 'events', 'explore', 'features', 'issues', 'login', 'marketplace',
  'new', 'notifications', 'orgs', 'organizations', 'pulls', 'search', 'security',
  'sessions', 'settings', 'signup', 'site', 'sponsors', 'topics', 'trending', 'users',
])
const invalid = 'Enter a valid GitHub repository URL.'
const missing = 'Include both the repository owner and repository name.'
const homepage = 'Enter the repository homepage URL instead of a file, branch or issue URL.'

export function parseGitHubUrl(input: string): Validation {
  const value = input.trim()
  if (!value) return { ok: false, error: 'Please enter a GitHub repository URL.' }
  if (input.length > 512) return { ok: false, error: 'Enter a shorter repository URL (512 characters maximum).' }

  // Inspect raw components before URL can resolve dot segments or rewrite backslashes.
  if (/[\s\\%@?#]/.test(value)) return { ok: false, error: invalid }
  const address = value.replace(/^https:\/\//i, '')
  const host = address.split('/', 1)[0]
  if (!host || host.includes(':')) return { ok: false, error: invalid }
  if (!hosts.has(host.toLowerCase())) return { ok: false, error: 'Please enter a URL from github.com.' }
  const rawPath = address.slice(host.length)
  if (rawPath.split('/').some(part => part === '.' || part === '..')) return { ok: false, error: invalid }
  const parsed = new URL('https://' + address)
  if (parsed.pathname !== (rawPath || '/')) return { ok: false, error: invalid }
  const [owner, segment, ...extra] = parsed.pathname.slice(1).split('/')
  if (!owner || !segment) return { ok: false, error: missing }
  if (extra.length > 1 || extra[0] || siteRoutes.has(owner.toLowerCase())) {
    return { ok: false, error: homepage }
  }

  const name = segment.replace(/\.git$/i, '')
  if (!name) return { ok: false, error: missing }
  if (owner.length > 39 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(owner) ||
      !/^[a-z0-9_.-]{1,100}$/i.test(name) || /^\.+$/.test(name) || /\.git$/i.test(name)) {
    return { ok: false, error: invalid }
  }

  const identifier = owner + '/' + name
  parsed.hostname = 'github.com'
  parsed.pathname = '/' + identifier
  return { ok: true, identity: { owner, name, identifier, url: parsed.href } }
}
