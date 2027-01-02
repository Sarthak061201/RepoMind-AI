import { useState, type KeyboardEvent } from 'react'
import { Box, Braces, ChevronDown, ChevronRight, CodeXml, FunctionSquare, Layers, Search } from 'lucide-react'
import { groups, matches } from '../../services/analysis/symbols/symbolIndex'
import type { SourceRun } from '../../types/analysis'
import { issues, symbolLimits, type CodeSymbol } from '../../types/symbols'

type Filter = keyof typeof groups | 'All symbols'
const pageSize = 60

function signature(item: CodeSymbol) {
  if (item.parameterCount === null) return item.name
  const names = item.parameters.map(p => (p.rest ? '…' : '') + (p.name ?? '{…}') +
    (p.optional ? '?' : '') + (p.hasDefault ? ' = …' : ''))
  if (item.parameterCount > names.length) names.push('…')
  return item.name + '(' + names.join(', ') + ')'
}

function move(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-symbol]'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  event.preventDefault()
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
    index + (event.key === 'ArrowDown' ? 1 : -1)
  buttons[next]?.focus()
}

interface Props {
  run?: SourceRun
  path?: string
  blobSha?: string | null
  outline: boolean
  selected?: string
  navigate: (item: CodeSymbol) => void
}

export function SymbolBrowser({ run, path, blobSha, outline, selected, navigate }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('All symbols')
  const [closed, setClosed] = useState(new Set<string>())
  const [page, setPage] = useState(0)
  const file = run?.files.find(f => f.path === path && f.blobSha === blobSha)
  const result = file?.symbols
  const label = outline ? 'Search file symbols' : 'Search analyzed symbols'
  if (!run) return <p className="p-4">Run Analyze Loaded Files to explore symbols.</p>
  if (outline && (!result || !('items' in result))) {
    return <p className="p-4">{!path ? 'Select a file to view its outline.' : !result ?
      'Run Analyze Loaded Files to include this file.' : result.status === 'unsupported' ?
        'Symbol extraction is not available for this language.' : 'No outline available. Run again to retry.'}</p>
  }
  const items = outline && result && 'items' in result ? result.items : run.index.items
  const parents = new Set(outline ? items.map(s => s.parentId) : [])
  const hidden = new Set<string>()
  const filtered = items.filter(item => {
    if (outline && !query.trim() && item.parentId && (closed.has(item.parentId) || hidden.has(item.parentId))) {
      hidden.add(item.id)
      return false
    }
    return matches(item, query, filter)
  })
  const size = outline ? symbolLimits.file : pageSize
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / size) - 1))
  return <section aria-label={outline ? 'File outline' : 'Workspace symbols'} className="symbol-browser">
    <div className="grid min-w-0 gap-2 p-3">
      {outline && <bdi className="truncate font-mono text-xs" title={path}>{path}</bdi>}
      <label htmlFor="symbol-query" className="flex min-w-0 items-center gap-2"><Search size={14} />{label}</label>
      <input id="symbol-query" type="search" placeholder={outline ? 'Filter outline' : 'Name, kind or file path'}
        maxLength={256} value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} />
      {outline ? <div className="flex gap-3 text-xs text-mint">
        <button onClick={() => { setQuery(''); setClosed(new Set()) }}>Expand all</button>
        <button onClick={() => { setQuery(''); setClosed(new Set(items.map(s => s.id))) }}>Collapse all</button>
      </div> : <select aria-label="Symbol kind" value={filter}
        onChange={e => { setFilter(e.target.value as Filter); setPage(0) }}>
        <option>All symbols</option>
        {Object.keys(groups).map(group => <option key={group}>{group}</option>)}
      </select>}
      {outline && result?.status === 'partial' && <p>{result.warnings.map(w => issues[w]).join(' ')}</p>}
      {!outline && !!(run.index.partial + run.index.failed) && <p>Some files have incomplete results.</p>}
      <div className="text-xs text-muted" role="status">{filtered.length} {outline ? 'visible' : 'matches in analyzed files'}</div>
      {!items.length && <p>No named symbols found.</p>}
    </div>
    <div className="symbol-results" onKeyDown={move}>
      {filtered.slice(current * size, (current + 1) * size).map(item => {
        const Icon = item.kind === 'class' ? Box : item.kind === 'function' ? FunctionSquare :
          groups.Methods.includes(item.kind) ? CodeXml : item.kind === 'interface' ? Layers : Braces
        const Toggle = closed.has(item.id) ? ChevronRight : ChevronDown
        const title = signature(item)
        const context = item.modifiers.map(m => m === 'jsx-return' ? 'JSX candidate' : m).join(' ')
        return <div key={item.id} className="symbol-row" data-selected={selected === item.id}
          style={{ paddingLeft: outline ? Math.min(item.depth, 6) * 11 + 4 : 4 }}>
          {outline && !query.trim() && (parents.has(item.id) ?
            <button className="symbol-toggle" aria-label={'Toggle ' + item.qualifiedName} aria-expanded={!closed.has(item.id)}
              onClick={() => {
                const next = new Set(closed)
                if (next.has(item.id)) next.delete(item.id)
                else next.add(item.id)
                setClosed(next)
              }}><Toggle size={14} /></button> : <span className="w-6 shrink-0" />)}
          <button data-symbol={item.qualifiedName} aria-pressed={selected === item.id}
            title={item.qualifiedName + ' · ' + title + ' · ' + item.path}
            onClick={() => navigate(item)}>
            <Icon size={15} className="shrink-0 text-mint" />
            <span className="min-w-0 flex-1">
              <bdi className="block truncate font-mono">{outline && !query.trim() ? title : item.qualifiedName}</bdi>
              <small>{item.kind}{context && ' · ' + context}{!outline && ' · ' + item.language}</small>
              {!outline && <small><bdi>{item.path}</bdi></small>}
            </span>
            <small>L{item.declarationRange.startLine + 1}</small>
          </button>
        </div>
      })}
    </div>
    {filtered.length > size && <div className="flex justify-between p-3">
      <button disabled={!current} onClick={() => setPage(current - 1)}>Previous</button>
      <span>{current + 1} / {Math.ceil(filtered.length / size)}</span>
      <button disabled={(current + 1) * size >= filtered.length} onClick={() => setPage(current + 1)}>Next</button>
    </div>}
  </section>
}
