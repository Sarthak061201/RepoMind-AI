export type RepositorySource = 'github' | 'zip' | 'local'
export type ExecutionMode = 'browser' | 'local'

/** Identifies one snapshot, even when Git history is unavailable. */
export interface RepositoryMetadata {
  id: string
  name: string
  owner: string | null
  description: string | null
  url: string | null
  defaultBranch: string | null
  primaryLanguage: string | null
  source: RepositorySource
  commitSha: string | null
  analyzedAt: string
}

/** Repository-relative entry without executable content or machine paths. */
export interface RepositoryFile {
  id: string
  name: string
  path: string
  extension: string | null
  language: string | null
  size: number | null
  type: 'file' | 'directory'
  parentPath: string | null
}

/** Live public information, independent of any analyzed revision. */
export interface GitHubRepositoryDetails {
  id: number
  owner: string
  ownerUrl: string
  name: string
  fullName: string
  url: string
  description: string | null
  defaultBranch: string | null
  primaryLanguage: string | null
  stars: number
  forks: number
  watchers: number | null
  openIssuesAndPullRequests: number
  sizeKB: number
  license: string | null
  visibility: 'public'
  private: false
  archived: boolean
  disabled: boolean
  fork: boolean
  createdAt: string
  updatedAt: string
  pushedAt: string | null
  topics: string[]
  fetchedAt: string
}
