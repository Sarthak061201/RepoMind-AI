import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowUpRight, CircleDot, GitFork, Layers, Repeat2 } from 'lucide-react'
import { Link } from '../components/Navigation'
import { graphFor } from '../services/graph/overview'
import type { FileNode } from '../types/graph'
import { useRepositoryWorkspace } from '../workspace/RepositoryWorkspaceProvider'
import './graph.css'

type Summary = NonNullable<ReturnType<typeof graphFor>>
type Open = (path: string) => void

function FileLink({ node, open }: { node: FileNode; open: Open }) {
  return <Link href="/explorer#dependencies" onClick={event => {
    if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) open(node.filePath)
  }}><bdi>{node.filePath}</bdi>{node.analysis === 'referenced-only' && <small>Referenced only</small>}</Link>
}

function Slice<T>({ items, render }: { items: T[]; render: (item: T, i: number) => ReactNode }) {
  const [start, setStart] = useState(0)
  const size = 6
  return <>
    {items.slice(start, start + size).map((item, i) => render(item, start + i))}
    {items.length > size && <div className="graph-pager">
      <button disabled={!start} onClick={() => setStart(start - size)}>Previous</button>
      <span>{start + 1}–{Math.min(start + size, items.length)} of {items.length}</span>
      <button disabled={start + size >= items.length} onClick={() => setStart(start + size)}>Next</button>
    </div>}
  </>
}

function Overview({ data, open }: { data: Summary; open: Open }) {
  const { stats: s, circles, index } = data
  const c = index.graph.coverage
  const byId = (id: string) => index.getNode(id)!
  const metrics = [
    ['File nodes', s.files, GitFork], ['Internal connections', s.connections, ArrowUpRight],
    ['Circular groups', s.circularGroups, Repeat2], ['Connected groups', s.components, Layers],
    ['Isolated files', s.isolated.length, CircleDot],
  ] as const
  const scope = c.scope === null ? 'Loaded files' : c.scope || 'Repository'
  return <>
    <section aria-label="Graph statistics" className="panel graph-summary">
      <div className="graph-metrics">{metrics.map(([label, value, Icon]) =>
        <div key={label}><Icon size={17} /><strong>{value.toLocaleString('en-US')}</strong>{label}</div>)}</div>
      <div className="graph-coverage">
        <strong>{c.status === 'cancelled' ? 'Analysis cancelled' : c.status === 'failed' ? 'Analysis failed' : 'Analysis complete'}
          {' · '}{c.partial ? 'Partial repository coverage' : 'All known files scanned'}</strong>
        <p><bdi>{scope}</bdi> · {s.analyzed} analyzed · {s.referenced} referenced only · {c.scanned} / {c.known} known files scanned for imports</p>
        {c.partial && <p>{c.treePartial && 'Incomplete file tree. '}{c.incomplete} partial extractions · {c.unavailable} unavailable · {c.unsupportedFiles} unsupported files. Other references may be missing.</p>}
        {!s.connections && <p>No internal dependencies observed.</p>}
        <details><summary>Import counts and connectivity</summary>
          <p>{c.counts.internal} internal occurrences · {c.counts.external} external candidates · {c.counts.unresolved} unresolved · {c.counts.ambiguous} ambiguous · {c.counts.unsupported} unsupported · {c.counts['non-literal']} non-literal</p>
          <p>{s.selfImports} self-imports · {s.circularFiles} files in circular groups · {s.largest.length} files in the largest connected group</p>
          <p>Incoming and outgoing averages {s.averageIncoming.toFixed(2)} each · Maximum incoming {s.maxIncoming} · Maximum outgoing {s.maxOutgoing}</p>
        </details>
      </div>
    </section>
    <div className="graph-grid">
      {(['incoming', 'outgoing'] as const).map(key => {
        const incoming = key === 'incoming'
        const Icon = incoming ? ArrowDownLeft : ArrowUpRight
        const max = s[key][0]?.[key]
        return <section key={key} className="panel">
          <h2><Icon size={18} />{incoming ? 'Most imported files' : 'Most outgoing dependencies'}</h2>
          <p>{incoming ? 'Distinct importing files' : 'Distinct files imported'} · Top 10</p>
          {!max && <p>No {key} imports observed.</p>}
          {s[key].map(n => <div className="graph-row" key={n.id}>
            <FileLink node={n} open={open} />
            <span className="graph-bar"><span style={{ width: n[key] / max * 100 + '%' }} /></span>
            <strong>{n[key]}</strong>
          </div>)}
        </section>
      })}
      <section className="panel">
        <h2><Repeat2 size={18} />Observed circular groups</h2>
        <p>{circles.length ? 'Expand a group to inspect one directed cycle and all members.' : 'No circular imports observed.'}</p>
        <Slice items={circles} render={(group, i) => <details key={group.id} className="graph-circle">
          <summary>Group {i + 1} · {group.size} {group.size === 1 ? 'file' : 'files'} · {group.internal} internal links</summary>
          <p>Representative cycle · {group.cycle.length - 1} hops</p>
          <Slice items={group.cycle} render={(id, j) => <span key={j}>{j > 0 && ' → '}<bdi>{byId(id).filePath}</bdi></span>} />
          <h3>Member files</h3>
          <Slice items={group.members} render={id => <div className="graph-row" key={id}><FileLink node={byId(id)} open={open} /></div>} />
        </details>} />
      </section>
      <section className="panel">
        <h2><CircleDot size={18} />Isolated files</h2>
        <p>{s.isolated.length ? 'No incoming or outgoing internal imports observed.' : 'No isolated files observed.'}</p>
        <Slice items={s.isolated} render={n => <div key={n.id} className="graph-row"><FileLink node={n} open={open} /></div>} />
      </section>
    </div>
  </>
}

export default function GraphPage() {
  const { actions, tree: { tree } } = useRepositoryWorkspace()
  const run = useSyncExternalStore(actions.analysis.subscribe, actions.analysis.snapshot)
  function content() {
    if (!tree) return 'Load a GitHub repository or ZIP on the dashboard to get started.'
    if (!run || run.repositoryId !== tree.repositoryId || run.treeSha !== tree.treeSha)
      return 'Run source analysis on the dashboard to inspect dependencies.'
    if (run.status === 'statistics') return 'Analysis in progress. The graph will update when analysis stops.'
    try {
      const data = graphFor(run)!
      return <Overview data={data} key={run.jobId} open={path => {
        if (actions.analysis.snapshot() !== run) return
        const node = tree.nodes.find(n => n.type === 'file' && n.path === path)
        if (node) void actions.select(node, true)
      }} />
    } catch {
      return <p role="alert">Could not build the dependency graph. Run analysis again on the dashboard.</p>
    }
  }
  const body = content()
  return <div className="graph-page">
    <h1>Graph Overview</h1>
    <p className="intro">Observed dependencies · Each connection points from an importer to an imported file.</p>
    {typeof body === 'string' ? <div className="panel p-6" role="status">{body}</div> : body}
    <Link className="button mt-5" href="/dashboard#source-analysis">Back to analysis</Link>
  </div>
}
