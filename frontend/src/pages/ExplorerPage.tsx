import { lazy, Suspense, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowLeft, Braces, ChevronRight, Copy, Crosshair, FileCode2, FileJson, FileText, FolderTree,
  GitBranch, MoreHorizontal, RefreshCw, RotateCcw, X,
} from 'lucide-react'
import { sharedLimits, subscribeLimits } from '../services/github/githubClient'
import { Link } from '../components/Navigation'
import type { PreferenceControls } from '../hooks/usePreferences'
import { useRepositoryWorkspace } from '../workspace/RepositoryWorkspaceProvider'
import { tabLabel } from '../workspace/workspace'
import { RepositoryTree, TreeFiles, TreeStats } from '../features/repository/RepositoryTree'
import { SourcePreview, SourceSummary } from '../features/repository/SourcePreview'
import { SourceAnalysis } from '../features/analysis/SourceAnalysis'
import { FileDependencies } from '../features/analysis/Dependencies'
import { SymbolBrowser } from '../features/analysis/SymbolBrowser'
import type { CodeSymbol } from '../types/symbols'
import './explorer.css'

const CodeViewer = lazy(() => import('../features/explorer/CodeViewer'))

function Tabs({ show }: { show: () => void }) {
  const { tabs, source, actions } = useRepositoryWorkspace()
  const strip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = strip.current
    if (!element) return
    function scrollTab() {
      const current = element?.querySelector<HTMLElement>('[aria-current]')?.parentElement
      if (current && element) {
        const offset = current.getBoundingClientRect().left - element.getBoundingClientRect().left
        if (offset < 0) element.scrollLeft += offset
        else if (offset + current.offsetWidth > element.clientWidth) {
          element.scrollLeft += offset + current.offsetWidth - element.clientWidth
        }
      }
    }
    scrollTab()
    const observer = new ResizeObserver(scrollTab)
    observer.observe(element)
    return () => observer.disconnect()
  }, [source.node])
  return <div className="tab-strip">
    <div className="file-tabs" ref={strip} role="group" aria-label="Open files">
      {tabs.map(node => {
        const Icon = node.inferredType === 'JSON' ? FileJson : node.inferredType === 'Markdown' ? FileText :
          node.inferredType === 'TSX' || node.inferredType === 'TypeScript' ? Braces : FileCode2
        return <div key={node.path} className={source.node === node ? 'current' : ''}>
          <button title={node.path} aria-current={source.node === node ? 'page' : undefined}
            onClick={() => { show(); void actions.select(node, true) }}>
            <Icon size={15} /><bdi>{tabLabel(node, tabs)}</bdi>
          </button>
          <button aria-label={'Close ' + node.path} title={'Close ' + node.path} onClick={() => actions.close(node)}><X size={13} /></button>
        </div>
      })}
    </div>
    {!!tabs.length && <details className="tab-menu" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
    }}>
      <summary title="Tab actions" aria-label="Tab actions"><MoreHorizontal size={18} /></summary>
      <div onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}>
        {source.node && tabs.includes(source.node) && tabs.length > 1 &&
          <button onClick={() => { if (source.node) actions.closeOthers(source.node) }}>Close other tabs</button>}
        <button onClick={() => actions.close()}>Close all tabs</button>
      </div>
    </details>}
  </div>
}

function Breadcrumbs({ path, reveal }: { path: string; reveal: (path: string) => void }) {
  const parts = path.split('/')
  const [copied, setCopied] = useState('')
  return <div className="path-bar">
    <nav aria-label="File path">
      {parts.map((part, index) => index === parts.length - 1 ? <bdi key={index}>{part}</bdi> :
        <span key={index}><button onClick={() => reveal(parts.slice(0, index + 1).join('/'))}>{part}</button><ChevronRight size={14} /></span>)}
    </nav>
    <span role="status">{copied}</span>
    <button title="Copy path" onClick={async () => {
      try { await navigator.clipboard.writeText(path); setCopied('Copied') }
      catch { setCopied('Copy unavailable') }
    }}><Copy size={14} /></button>
  </div>
}

export default function ExplorerPage({ preferences }: { preferences: PreferenceControls }) {
  const { metadata, tree: state, actions, source, notice, tabs, jump } = useRepositoryWorkspace()
  const { tree } = state
  const quota = useSyncExternalStore(subscribeLimits, sharedLimits)
  const [panel, setPanel] = useState(location.hash === '#dependencies' ? 'Dependencies' : location.hash === '#symbols' ? 'Symbols' : 'Files')
  const [reading, setReading] = useState(!!source.node && panel !== 'Symbols')
  const [target, setTarget] = useState<{ jobId: number; id: string }>()
  const run = useSyncExternalStore(actions.analysis.subscribe,
    () => panel === 'Files' && !target && !jump ? undefined : actions.analysis.snapshot())
  const occurrence = jump && run?.jobId === jump.jobId ? run.dependencies.items.find(item => item.id === jump.id) : undefined
  const selected = target && target.jobId === run?.jobId ? run.index.items.find(item => item.id === target.id) : undefined
  useLayoutEffect(() => {
    if (target && (!selected || selected.path !== source.node?.path)) setTarget(undefined)
  }, [target, selected, source.node])

  function navigate(item: CodeSymbol) {
    if (!tree || tree.repositoryId !== item.repositoryId || tree.treeSha !== item.treeSha ||
        !run || !run.index.items.includes(item) || actions.analysis.snapshot() !== run) return
    const node = tree.nodes.find(n => n.path === item.path && n.sha === item.blobSha)
    if (!node) return
    void actions.select(node, true)
    if (actions.snapshot().source.node === node) {
      setTarget({ jobId: run.jobId, id: item.id })
      setReading(true)
    }
  }
  const [expanded, setExpanded] = useState(false)
  const [max, setMax] = useState(480)
  const layout = useRef<HTMLDivElement>(null)
  const width = Math.min(max, preferences.editor.treeWidth)
  const focused = reading && expanded && source.status === 'success'
  useLayoutEffect(() => {
    const element = layout.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setMax(Math.min(480, Math.max(200, Math.floor(entry.contentRect.width * .45)))))
    observer.observe(element)
    return () => observer.disconnect()
  }, [tree])

  function resize(value: number) {
    preferences.updateEditor({ treeWidth: Math.round(Math.min(max, Math.max(200, value))) })
  }
  function reveal(path: string) {
    setExpanded(false)
    if (window.matchMedia('(max-width: 759px)').matches) setReading(false)
    setPanel('Files')
    actions.reveal(path)
  }
  if (metadata.status !== 'success' && !tree) return <section className="feature panel">
    <FolderTree size={38} className="text-mint" />
    <h1>No repository loaded</h1>
    <p>Load a public GitHub repository or local ZIP to start exploring its source files.</p>
    <Link href="/dashboard" className="button primary">Go to Dashboard</Link>
  </section>
  const repo = metadata.status === 'success' ? metadata.details : undefined
  if (!tree && repo) return <section className="panel p-6">
    <h1 className="break-all">{repo.fullName}</h1>
    <p>Repository information is available.</p>
    <RepositoryTree />
  </section>
  if (!tree) return null
  const name = repo?.fullName ?? tree.repositoryName
  const limits = repo && (quota ?? state.limits)
  return <section className={'explorer' + (focused ? ' wide' : '') + (reading && source.node ? ' reading' : '')}
    aria-label="File explorer">
    <header className="repo-strip">
      <FolderTree size={18} className="text-mint shrink-0" />
      <h1 title={name}>{name}</h1>
      {tree.branch ? <span title={tree.branch}><GitBranch size={14} />{tree.branch}</span> : <span>Local ZIP</span>}
      {limits?.remaining != null && limits.limit != null &&
        <small className="quota">GitHub API · {limits.remaining} / {limits.limit} remaining</small>}
      {!repo ? null : state.status === 'loading' ? <button onClick={actions.trees.cancel}>Cancel refresh</button> :
        <button title="Refresh tree" onClick={() => void actions.trees.load(repo, true)}><RefreshCw size={16} /></button>}
      <button title="Clear repository" onClick={actions.clear}><X size={16} /></button>
    </header>
    <SourceAnalysis compact />
    {state.error && <p className="editor-notice" role="alert">{state.error.message}
      {state.error.retryAt && ' ' + new Date(state.error.retryAt).toLocaleString()}</p>}
    {notice && <p className="editor-notice" role="alert">{notice}</p>}
    <div className="explorer-body" ref={layout} style={{ gridTemplateColumns: width + 'px 6px minmax(0, 1fr)' }}>
      <aside className="file-panel">
        <div className="explorer-panels" role="group" aria-label="Explorer panels">
          {['Files', 'Outline', 'Symbols', 'Dependencies'].map(name => <button key={name} aria-pressed={panel === name}
            onClick={() => setPanel(name)}>{name}</button>)}
        </div>
        {panel === 'Files' ? <>
          <div className="file-heading">
            <strong>Files</strong>
            <span>{tree.partial ? 'Partial · ' : ''}{tree.totalFiles.toLocaleString()}</span>
            <button className="ml-auto" title="Reveal active file" disabled={!source.node}
              onClick={() => { if (source.node) reveal(source.node.path) }}><Crosshair size={16} /></button>
            <button title="Reset tree width" onClick={() => preferences.updateEditor({ treeWidth: 280 })}><RotateCcw size={15} /></button>
          </div>
          {tree.warnings.map(message => <p key={message} className="editor-notice">{message}</p>)}
          <TreeFiles tree={tree} onSelect={() => setReading(true)} />
          <details className="explorer-stats">
            <summary>Structure and eligibility</summary>
            <TreeStats tree={tree} />
            <SourceSummary tree={tree} state={source} />
          </details>
        </> : panel === 'Dependencies' ? <FileDependencies key={JSON.stringify([source.node?.path, run?.jobId])}
          run={run} path={source.node?.path} open={(item, target) => {
            if (actions.openDependency(item, target)) {
              setTarget(undefined)
              setReading(true)
            }
          }} /> : <SymbolBrowser key={panel + (panel === 'Outline' ? source.node?.path : '') + run?.jobId}
          run={run} path={source.node?.path} blobSha={source.node?.sha} outline={panel === 'Outline'}
          selected={selected?.id} navigate={navigate} />}
      </aside>
      <div role="separator" tabIndex={0} className="divider" aria-label="File tree width" aria-orientation="vertical"
        aria-valuemin={200} aria-valuemax={max} aria-valuenow={width}
        onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId) && layout.current) {
            resize(event.clientX - layout.current.getBoundingClientRect().left)
          }
        }}
        onDoubleClick={() => resize(280)}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft') resize(width - 10)
          else if (event.key === 'ArrowRight') resize(width + 10)
          else if (event.key === 'Home') resize(200)
          else if (event.key === 'End') resize(max)
          else if (event.key === 'Enter') resize(280)
          else return
          event.preventDefault()
        }} />
      <section className="viewer-pane" aria-label="File viewer">
        {source.node && <button className="mobile-back" onClick={() => { setReading(false); setExpanded(false) }}>
          <ArrowLeft size={16} />Back to files</button>}
        <Tabs show={() => setReading(true)} />
        {source.status === 'success' ? <>
          <Breadcrumbs key={source.node.path} path={source.node.path} reveal={reveal} />
          <Suspense fallback={<p role="status">Opening viewer...</p>}>
            <CodeViewer target={selected} occurrence={occurrence} request={target ?? jump} key={source.node.path} source={source} preferences={preferences}
              expanded={focused} expand={() => { setReading(true); setExpanded(!focused) }} />
          </Suspense>
        </> : source.node ? <SourcePreview state={source} onClose={actions.dismiss} onCancel={actions.cancel}
          onRetry={() => { if (source.node) void actions.select(source.node) }} /> :
          <div className="no-file"><FileCode2 size={36} /><h2>Choose a file</h2>
            <p>Select a file in the tree{tabs.length ? ' or reopen a tab' : ''} to view its source.</p>
            <p>{repo ? 'Uncached previews use one GitHub request.' : 'ZIP entries are read locally.'}</p></div>}
      </section>
    </div>
  </section>
}
