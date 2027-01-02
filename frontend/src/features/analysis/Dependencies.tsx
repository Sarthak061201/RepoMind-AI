import { useMemo, useState } from 'react'
import { ArrowRight, ArrowUpRight, GitFork, Search } from 'lucide-react'
import { Link } from '../../components/Navigation'
import type { SourceRun } from '../../types/analysis'
import { statuses, type Dependency, type ResolutionStatus } from '../../types/dependencies'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'
import './dependencies.css'

const labels = {
  internal: 'Internal', external: 'External candidates', unresolved: 'Unresolved',
  ambiguous: 'Ambiguous', unsupported: 'Unsupported', 'non-literal': 'Non-literal',
}
const pageSize = 30

function badge(item: Dependency) {
  return <span className="dep-status" data-state={item.status}>{labels[item.status]}</span>
}

function kind(item: Dependency) {
  return (item.typeOnly ? 'type-only ' : '') + item.kind
}

function coverage(run: SourceRun) {
  const d = run.dependencies
  return run.status !== 'completed' || run.partial || d.partial > 0 || d.failed > 0 || d.scanned < run.syntax.supportedTree
}

function Pages({ length, page, change }: { length: number; page: number; change: (value: number) => void }) {
  if (length <= pageSize) return null
  return <div className="flex items-center justify-between gap-1 py-2 text-xs">
    <button className="button" disabled={!page} onClick={() => change(page - 1)}>Previous</button>
    <span>{page + 1} / {Math.ceil(length / pageSize)}</span>
    <button className="button" disabled={(page + 1) * pageSize >= length} onClick={() => change(page + 1)}>Next</button>
  </div>
}

export function Dependencies({ run }: { run: SourceRun }) {
  const { actions } = useRepositoryWorkspace()
  const [filter, setFilter] = useState<ResolutionStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const d = run.dependencies
  const results = useMemo(() => {
    const term = query.trim().toLowerCase()
    return d.items.filter(item => (filter === 'all' || item.status === filter) &&
      (!term || [item.path, item.specifier, item.target, ...item.names].some(s => s?.toLowerCase().includes(term))))
  }, [d, filter, query])
  const metrics = [
    ['Occurrences', d.items.length], ['Internal links', d.relationships], ['External candidates', d.counts.external],
    ['Unresolved', d.counts.unresolved], ['Ambiguous', d.counts.ambiguous], ['Files with imports', d.outgoing.size],
  ] as const
  const busy = run.status === 'statistics'
  return <section aria-label="Dependencies" className="grid min-w-0 grid-cols-1 gap-3 border-t border-line pt-4">
    <h3 className="flex items-center gap-2"><GitFork size={17} className="text-mint" />Dependencies</h3>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {metrics.map(([label, count]) => <div key={label} className="rounded-lg bg-raised px-3 py-2">
        <dt className="text-xs text-muted">{label}</dt><dd className="text-lg font-semibold">{count.toLocaleString()}</dd>
      </div>)}
    </dl>
    <div className="text-xs">
      <strong>{busy ? 'Scanning imports' : coverage(run) ? 'Partial dependency coverage' : 'Scan complete for supported files'}</strong>
      <p>{d.scanned} / {run.syntax.supportedTree} known supported files scanned · {d.partial} partial · {d.failed} unavailable
        {' · '}{d.extractionMs.toFixed(2)} ms extracting · {d.resolutionMs.toFixed(2)} ms resolving</p>
      {!!d.partial && <p className="warning">Syntax recovery or retention limits may have omitted imports or names.</p>}
      {run.status === 'failed' && <p>Analysis stopped with an error. Only retained results are shown.</p>}
      {run.status === 'cancelled' && <p>Cancelled. Results cover files processed before cancellation.</p>}
    </div>
    {!busy && (!d.items.length ? <p>{d.scanned ? 'No imports observed in scanned files.' : 'No dependency information available.'}</p> : <>
      <div className="dep-tools">
        <label className="flex min-w-0 flex-1 items-center gap-2"><Search size={16} />
          <input type="search" aria-label="Search dependencies" placeholder="Search paths, modules or names" maxLength={256}
            value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} />
        </label>
        <select aria-label="Filter dependencies" value={filter} onChange={e => {
          setFilter(e.target.value as typeof filter)
          setPage(0)
        }}>
          <option value="all">All imports</option>
          {statuses.map(status => <option key={status} value={status}>{labels[status]} ({d.counts[status]})</option>)}
        </select>
      </div>
      <p className="text-xs" role="status">{results.length} matches · Select a source line to inspect the import.</p>
      <div className="dep-table">
        <div className="dep-row dep-head"><span>Source · Line</span><span>Module · Names</span><span>Target / Reason</span><span>Kind</span><span>Status</span></div>
        {results.slice(page * pageSize, (page + 1) * pageSize).map(item => {
          const open = (target: boolean) => (event: React.MouseEvent) => {
            if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) actions.openDependency(item, target)
          }
          return <div className="dep-row" key={item.id}>
            <Link href="/explorer#dependencies" onClick={open(false)}><bdi>{item.path}</bdi> · L{item.range.startLine + 1} <ArrowUpRight size={13} /></Link>
            <div><bdi>{item.specifier ?? 'Computed expression'}</bdi>
              {!!item.names.length && <small className="block text-muted">{item.names.join(', ')}</small>}</div>
            {item.target ? <Link href="/explorer#dependencies" onClick={open(true)}><ArrowRight size={13} /> <bdi>{item.target}</bdi></Link> :
              <span className="text-muted">{item.reason}</span>}
            <span>{kind(item)}</span>{badge(item)}
          </div>
        })}
      </div>
      <Pages length={results.length} page={page} change={setPage} />
    </>)}
  </section>
}

interface PanelProps {
  run?: SourceRun
  path?: string
  open: (item: Dependency, target: boolean) => void
}

export function FileDependencies({ run, path, open }: PanelProps) {
  const [page, setPage] = useState(0)
  const [group, setGroup] = useState('Imports')
  if (!path) return <p className="p-3">Select a file to inspect its dependencies.</p>
  if (!run) return <p className="p-3">Dependency information unavailable. Run analysis first.</p>
  const index = run.dependencies
  const file = run.files.find(f => f.path === path)
  const outgoing = index.outgoing.get(path) ?? []
  const groups = new Map([
    ['Imports', outgoing.filter(item => item.status === 'internal')],
    ['Imported by', index.incoming.get(path) ?? []],
    ['External', outgoing.filter(item => item.status === 'external')],
    ['Unresolved', outgoing.filter(item => item.status !== 'internal' && item.status !== 'external')],
  ])
  const items = groups.get(group)!
  const incoming = group === 'Imported by'
  return <section className="dep-panel" aria-label="File dependencies">
    <strong className="break-all"><bdi>{path}</bdi></strong>
    <div className="grid grid-cols-2 gap-1 py-3">
      {[...groups].map(([name, list]) => <button key={name} aria-pressed={group === name}
        onClick={() => { setPage(0); setGroup(name) }}>{name} ({list.length})</button>)}
    </div>
    {!file ? <p>File not analyzed. Incoming references may still be available.</p> :
      file.dependencies.status === 'partial' ? <p>Partial import extraction.</p> :
      file.dependencies.status !== 'complete' ? <p>Dependency information unavailable for this file.</p> :
      !outgoing.length && <p>No dependencies observed in this file.</p>}
    {coverage(run) && <p>Partial coverage. References may be missing.</p>}
    {incoming && <p>Only imports observed in scanned files are shown.</p>}
    {!items.length && <p>No matching references observed.</p>}
    {items.slice(page * pageSize, (page + 1) * pageSize).map(item => <article key={item.id}>
      {badge(item)}
      <div className="mt-2"><bdi>{item.specifier ?? 'Computed expression'}</bdi> · {kind(item)}</div>
      <p>{item.reason}</p>
      {!incoming && item.target && <button onClick={() => open(item, true)}>Open <bdi>{item.target}</bdi> →</button>}
      <button onClick={() => open(item, false)}>{incoming ? item.path : 'Jump to import'} · L{item.range.startLine + 1}</button>
    </article>)}
    <Pages length={items.length} page={page} change={setPage} />
  </section>
}
