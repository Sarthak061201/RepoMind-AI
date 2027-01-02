import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Braces, FileJson, File, FileCode2, FileText,
  Folder, FolderOpen, FolderTree, GitBranch, GitCommitHorizontal, Link2, RefreshCw, Search, X,
} from 'lucide-react'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'
import { SourcePreview, SourceSummary } from './SourcePreview'
import { appConfig } from '../../config/app.config'
import type { RepositoryTree as Tree, TreeNode } from '../../types/repositoryTree'
import { pageSize, treePage, visibleNodes } from '../../utils/buildFileTree'
import { formatSize } from '../../utils/repositoryFormat'

function bytes(size: number) {
  return size < 1024 ? size + ' B' : formatSize(size / 1024)
}

export function TreeAction({ label = 'Load File Tree' }: { label?: string }) {
  const { metadata, tree: state, actions } = useRepositoryWorkspace()
  const onCancel = actions.trees.cancel
  function onLoad(refresh: boolean) {
    if (metadata.status === 'success') void actions.trees.load(metadata.details, refresh)
  }
  const { status, tree, error } = state
  const retryAt = error?.retryAt
  const [readyAt, setReadyAt] = useState<number>()
  useEffect(() => {
    if (!retryAt) return
    const timer = setTimeout(() => setReadyAt(retryAt), retryAt - Date.now())
    return () => clearTimeout(timer)
  }, [retryAt])
  const loading = status === 'loading'
  return loading ? <button className="button" onClick={onCancel}>Cancel tree load</button> :
    <button disabled={!!retryAt && readyAt !== retryAt} className={tree ? 'button' : 'button primary'} onClick={() => onLoad(!!tree || !!error)}>
      {tree && <RefreshCw size={15} />}{error ? 'Retry tree' : tree ? 'Refresh tree' : label}
    </button>
}

export function RepositoryTree() {
  const { tree: state } = useRepositoryWorkspace()
  const { status, tree, error } = state
  const loading = status === 'loading'
  return <section className="file-tree" aria-label="Repository structure">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2><FolderTree size={19} className="text-mint" />File tree</h2>
        <p>Browse folders and select a file for a read-only preview.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tree && <a className="button primary" href="#source-analysis">Review analysis</a>}
        {tree?.treeSha !== null && <TreeAction />}
      </div>
    </header>
    <div role="status" className="mt-2">
      {loading && 'Loading file tree from GitHub...'}
      {status === 'cancelled' && 'Tree request cancelled.'}
      {status === 'success' && <span className="sr-only">File tree loaded.</span>}
    </div>
    {error && <p role="alert" className="invalid">{error.message}
      {error.retryAt && ' Retry after ' + new Date(error.retryAt).toLocaleString()}</p>}
    {tree && <>
      <p className="text-xs">{status !== 'success' && 'Showing previous tree. '}
        {state.cached && 'Cached · '}{tree.treeSha ? 'Fetched' : 'Opened'} {new Date(tree.fetchedAt).toLocaleString()}</p>
      <TreePreview tree={tree} />
    </>}
  </section>
}

export function TreeStats({ tree }: { tree: Tree }) {
  const { maxRepositorySizeMB, maxFileSizeKB } = appConfig.limits
  const overBudget = tree.totalKnownBytes > maxRepositorySizeMB * 1024 ** 2 ||
    tree.nodes.some(node => node.size !== null && node.size > maxFileSizeKB * 1024)
  return <div className="structure">
    <div className="flex flex-wrap items-center gap-2">
      <h3>{tree.repositoryName}</h3>
      {tree.branch ? <span className="badge"><GitBranch size={13} /> {tree.branch}</span> : <span className="badge">Local ZIP</span>}
      <strong className={tree.partial ? 'warning' : 'text-mint'}>
        {tree.partial ? 'Partial tree and statistics' : 'Complete tree'}
      </strong>
    </div>
    {tree.warnings.map(message => <div role="status" className="warning mt-1" key={message}>{message}</div>)}
    <dl>
      <div><dt>Files</dt><dd>{tree.totalFiles}</dd></div>
      <div><dt>Folders</dt><dd>{tree.totalDirectories}</dd></div>
      <div><dt>Symlinks</dt><dd>{tree.symlinks}</dd></div>
      <div><dt>Submodules</dt><dd>{tree.submodules}</dd></div>
      <div><dt>Known size</dt><dd title={tree.totalKnownBytes + ' bytes'}>{bytes(tree.totalKnownBytes)}</dd></div>
      <div><dt>Folder depth</dt><dd>{tree.maxDirectoryDepth}</dd></div>
    </dl>
    {tree.unknownSizeFiles > 0 && <p>Files with unknown size: {tree.unknownSizeFiles}</p>}
    {overBudget && <p>File metadata is visible even when source processing limits are exceeded
      ({maxFileSizeKB} KB per file, {maxRepositorySizeMB} MB total).</p>}
    {!!tree.extensions.length && <div className="flex flex-wrap items-center gap-2 text-muted">
      Top extensions by file count
      {tree.extensions.slice(0, 6).map(([ext, n]) => <span className="badge" key={ext}>.{ext} · {n}</span>)}
    </div>}
  </div>
}

function TreePreview({ tree }: { tree: Tree }) {
  const { source, actions: service, notice } = useRepositoryWorkspace()
  const workspace = useRef<HTMLDivElement>(null)
  const lastButton = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (source.node && lastButton.current) {
      const preview = workspace.current?.querySelector<HTMLElement>('.source-preview')
      preview?.focus({ preventScroll: true })
      preview?.scrollIntoView({ block: 'nearest' })
    } else if (lastButton.current) {
      const button = lastButton.current
      if (button.isConnected) button.focus()
      else workspace.current?.querySelector('input')?.focus()
      lastButton.current = null
    }
  }, [source.node])
  return <>
    <TreeStats tree={tree} />
    {!tree.nodes.length ? <p>{tree.partial ? 'No usable paths returned.' : 'This repository is empty.'}</p> : <>
      <SourceSummary tree={tree} state={source} />
      <div ref={workspace} className={source.node ? 'source-workspace selecting' : 'source-workspace'}>
        {notice && <p role="alert">{notice}</p>}
        <TreeFiles tree={tree} onSelect={button => { lastButton.current = button }} />
        <SourcePreview state={source} onClose={service.dismiss} onCancel={service.cancel}
          onRetry={() => { if (source.node) void service.select(source.node) }} />
      </div>
    </>}
  </>
}

export function TreeFiles({ tree, onSelect }: { tree: Tree; onSelect: (button: HTMLButtonElement) => void }) {
  const { expanded, query, page, source, actions, reveal } = useRepositoryWorkspace()
  const list = useRef<HTMLUListElement>(null)
  const pending = useRef<number | null>(null)
  const setPage = (page: number) => actions.browse({ page })
  const setExpanded = (expanded: Set<string>) => actions.browse({ expanded })
  const setQuery = (query: string) => actions.browse({ query })
  const searching = !!query.trim()
  const visible = visibleNodes(tree.nodes, expanded, query)
  const rows = treePage(visible, page)

  function search(text: string) {
    setQuery(text)
    setPage(0)
  }

  function toggle(node: TreeNode) {
    const next = new Set(expanded)
    if (!next.delete(node.path)) next.add(node.path)
    setExpanded(next)
  }


  function focusRow(index: number) {
    const row = list.current?.children[index % pageSize]?.querySelector<HTMLElement>('.tree-row')
    row?.focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
  }

  useLayoutEffect(() => {
    if (!reveal) return
    const index = rows.findIndex(item => item.path === reveal.path)
    if (index >= 0) focusRow(index)
  }, [reveal])

  useLayoutEffect(() => {
    if (pending.current !== null) {
      focusRow(pending.current)
      pending.current = null
    }
  }, [page])

  function navigate(event: React.KeyboardEvent<HTMLUListElement>) {
    const item = (event.target as HTMLElement).closest('li')
    if (!item) return
    const index = page * pageSize + Array.from(event.currentTarget.children).indexOf(item)
    const node = visible[index]
    let next = index
    switch (event.key) {
      case 'ArrowUp': next--; break
      case 'ArrowDown': next++; break
      case 'Home': next = 0; break
      case 'End': next = visible.length - 1; break
      case 'ArrowRight':
        if (!node.children.length) return
        if (!searching && !expanded.has(node.path)) toggle(node)
        else next++
        break
      case 'ArrowLeft':
        if (!searching && expanded.has(node.path) && node.children.length) toggle(node)
        else next = visible.findIndex(parent => parent.path === node.parentPath)
        break
      default: return
    }
    event.preventDefault()
    if (next < 0 || next >= visible.length || next === index) return
    if (Math.floor(next / pageSize) === page) focusRow(next)
    else {
      pending.current = next
      setPage(Math.floor(next / pageSize))
    }
  }

  return (
    <div className="source-files">
      <div className="tree-tools">
        <div className="url-field">
          <Search size={16} />
          <input aria-label="Search file tree" placeholder="Search names or paths" value={query}
            onChange={event => search(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape') search('') }} />
          {query && <button className="icon-button" aria-label="Clear search" onClick={() => search('')}><X /></button>}
        </div>
        {!searching && <>
          <button className="button" onClick={() => {
            setExpanded(new Set(tree.nodes.filter(node => node.children.length).map(node => node.path)))
            setPage(0)
          }}><ChevronsUpDown size={15} />Expand all</button>
          <button className="button" onClick={() => { setExpanded(new Set()); setPage(0) }}>
            <ChevronsDownUp size={15} />Collapse all</button>
        </>}
      </div>
      {!rows.length && <p role="status">No matching files or folders. Try a different name or path.</p>}
      {rows.length > 0 && <ul ref={list} onKeyDown={navigate} className="tree-rows" key={page} aria-label="Files and folders">
        {rows.map(node => <TreeRow key={node.path} node={node} open={searching || expanded.has(node.path)}
          selected={source.node === node || (node.type === 'directory' && !!source.node?.path.startsWith(node.path + '/'))} select={button => {
            onSelect(button)
            void actions.select(node)
          }}
          toggle={searching ? undefined : () => toggle(node)} />)}
      </ul>}
      {visible.length > pageSize && <div className="mt-2 flex items-center justify-between gap-1">
        <button className="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <span role="status">{page + 1} / {Math.ceil(visible.length / pageSize)}</span>
        <button className="button" disabled={(page + 1) * pageSize >= visible.length}
          onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </div>
  )
}

function TreeRow({ node, open, toggle, selected, select }: {
  node: TreeNode
  open: boolean
  toggle?: () => void
  selected: boolean
  select: (button: HTMLButtonElement) => void
}) {
  const folder = node.type === 'directory'
  const Icon = node.inferredType === 'JSON' ? FileJson : ['TypeScript', 'TSX', 'JavaScript', 'JSX'].includes(node.inferredType ?? '') ? Braces : folder ? (open ? FolderOpen : Folder) : node.type === 'symlink' ? Link2 :
    node.type === 'submodule' ? GitCommitHorizontal : node.inferredType === 'Unknown' ? File :
      ['Markdown', 'Text'].includes(node.inferredType ?? '') ? FileText : FileCode2
  const Chevron = open ? ChevronDown : ChevronRight
  const interactive = folder && node.children.length > 0 && toggle
  const content = <>
    {folder && node.children.length ? <Chevron size={15} /> : <span className="w-[15px] shrink-0" />}
    <Icon size={16} className={folder ? 'text-sky' : 'text-mint'} />
    <bdi className="min-w-0">{node.name}</bdi>
    <span className="ml-auto text-muted">{node.type === 'file' ?
      <><span className="tree-kind" title={'Inferred from filename: ' + node.inferredType}>{node.inferredType}</span> {node.size === null ? '' : bytes(node.size)}</> :
      folder ? '' : node.type}</span>
  </>
  const props = { className: 'tree-row', title: node.path, 'aria-label': node.path + ', ' + (node.inferredType ? 'inferred ' + node.inferredType : node.type)
      + (node.size === null ? '' : ', ' + bytes(node.size)),
    style: { paddingLeft: 'min(' + (6 + node.depth * 16) + 'px, 28%)' } }
  return <li>
    {!folder ? <button {...props} aria-pressed={selected} onClick={event => select(event.currentTarget)}>{content}</button> :
      interactive ? <button {...props} data-ancestor={selected} aria-expanded={open} onClick={toggle}>{content}</button> :
      <div {...props} tabIndex={0}>{content}</div>}
    <span className="tree-path">{node.path}</span>
  </li>
}
