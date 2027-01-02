import { useState } from 'react'
import { ArrowUpRight, CircleDot, Eye, GitFork, RefreshCw, Star, X } from 'lucide-react'
import { External } from '../../components/Navigation'
import type { Limits } from '../../services/github/githubClient'
import type { GitHubRepositoryDetails } from '../../types/repository'
import { calendar, compact, formatSize, statistics } from '../../utils/repositoryFormat'
import type { TreeState } from '../../services/github/repositoryTreeService'
import { RepositoryTree } from './RepositoryTree'
import { CopyUrl } from './RepositoryPreview'

interface Props {
  details: GitHubRepositoryDetails
  limits: Limits | null
  metadataCached: boolean
  onSourceQuota: (limits: Limits | null) => void
  treeState: TreeState
  onLoadTree: (refresh: boolean) => void
  onCancelTree: () => void
  onRefresh: () => void
  onClear: () => void
}

const icons = [Star, GitFork, Eye, CircleDot]

export function RepositoryOverview({ details: repo, limits, metadataCached, onSourceQuota, treeState, onLoadTree, onCancelTree, onRefresh, onClear }: Props) {
  const [expanded, setExpanded] = useState(false)
  const details = [
    ['Primary language', repo.primaryLanguage],
    ['Default branch', repo.defaultBranch],
    ['Repository size', formatSize(repo.sizeKB)],
    ['License', repo.license],
    ['Created', calendar.format(new Date(repo.createdAt))],
    ['Last push', repo.pushedAt && calendar.format(new Date(repo.pushedAt))],
  ]
  return <section className="identity overview" aria-label="Repository overview">
    <header className="flex flex-wrap items-center gap-2">
      <h2><External className="text-mint hover:underline" href={repo.ownerUrl}>{repo.owner}</External>
        <span className="text-muted"> / </span>{repo.name}</h2>
      <span className="badge">Public</span>
      {repo.archived && <span className="badge">Archived</span>}
      {repo.fork && <span className="badge">Fork</span>}
      {repo.disabled && <span className="badge">Disabled</span>}
    </header>
    <p className="mt-2 text-sm">{repo.description || 'No repository description available.'}</p>
    {repo.topics.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
      {repo.topics.slice(0, expanded ? undefined : 6).map(topic =>
        <span key={topic} className="rounded-md bg-raised px-2 py-1 text-sky">{topic}</span>)}
      {repo.topics.length > 6 && <button className="text-mint hover:underline" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show more'}</button>}
    </div>}
    <dl className="stats">
      {statistics(repo).map(([label, value], index) => {
        const Icon = icons[index]
        return <div key={label}>
          <dt><Icon size={16} className="text-mint" />{label}</dt>
          <dd title={value?.toLocaleString()}>
            {value == null ? 'Unavailable' : <>
              <span aria-hidden="true">{compact.format(value)}</span>
              <span className="sr-only">{value.toLocaleString()}</span>
            </>}
          </dd>
        </div>
      })}
    </dl>
    <dl className="facts">
      {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Unavailable'}</dd></div>)}
    </dl>
    <div className="mt-5 flex flex-wrap gap-2">
      <External href={repo.url} className="button">View on GitHub <ArrowUpRight size={16} /></External>
      <CopyUrl url={repo.url} />
      <button className="button" onClick={onRefresh}><RefreshCw size={15} />Refresh metadata</button>
      <button className="button" onClick={onClear}><X size={15} />Clear repository</button>
    </div>
    <footer className="mt-4 flex flex-wrap justify-between gap-1 text-muted">
      <span>{!metadataCached ? 'Fetched' : 'Cached · Fetched'} {new Date(repo.fetchedAt).toLocaleString()}</span>
      {limits?.remaining != null && limits.limit && limits.remaining <= limits.limit ?
        <span>GitHub API requests remaining: {limits.remaining} / {limits.limit}
          {limits.remaining === 0 && limits.resetAt && ' · Resets ' + new Date(limits.resetAt).toLocaleString()}
        </span> : null}
    </footer>
    <RepositoryTree repo={repo} onSourceQuota={onSourceQuota} state={treeState} onLoad={onLoadTree} onCancel={onCancelTree} />
  </section>
}
