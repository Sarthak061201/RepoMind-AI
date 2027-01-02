import type { GitHubRepositoryDetails } from '../types/repository'

export const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export const calendar = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

export function formatSize(kb: number) {
  const unit = kb >= 1024 ** 2 ? 2 : kb >= 1024 ? 1 : 0
  return (kb / 1024 ** unit).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' ' + ['KB', 'MB', 'GB'][unit]
}

export function statistics(repo: GitHubRepositoryDetails) {
  return [
    ['Stars', repo.stars],
    ['Forks', repo.forks],
    ['Watchers', repo.watchers],
    ['Open issues and pull requests', repo.openIssuesAndPullRequests],
  ] as const
}
