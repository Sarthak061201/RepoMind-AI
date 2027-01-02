import { useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronRight, ListTree } from 'lucide-react'
import type { SourceFile } from '../../types/source'
import type { SourceRange, SyntaxMetrics } from '../../types/parsing'
import { grammars, matchingSyntax } from '../../services/analysis/parsing/languageRegistry'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'

type Reveal = (range: SourceRange) => void

function Preview({ result, reveal }: { result: SyntaxMetrics; reveal: Reveal }) {
  const { preview, diagnostics } = result
  const levels = () => new Set(preview.flatMap((node, i) => node.depth < 2 ? [i] : []))
  const [open, setOpen] = useState(levels)
  const parents: boolean[] = []
  const omitted = result.errors + result.missing - diagnostics.length
  return <>
    <div className="px-3 py-2 text-xs">
      <strong>{result.language} {grammars[result.language].version}</strong> · {result.status === 'parsed' ? 'Parsed' : 'Parsed with errors'}
      {' · '}{result.parseMs.toFixed(2)} ms · Root <code>{result.root}</code>
      <p>{result.visited.toLocaleString()} visited · {result.named.toLocaleString()} named · Depth {result.maxDepth}
        {' · '}{result.errors} errors · {result.missing} missing</p>
      {result.incomplete && <p>Traversal limit reached. Counts and diagnostics are partial.</p>}
      {result.truncated && <p>Preview truncated by node or depth limits.</p>}
    </div>
    {diagnostics.map((d, i) => <button className="block px-3 py-1 text-left text-xs" key={i} onClick={() => reveal(d)}>
      {d.kind === 'error' ? 'Unexpected syntax' : 'Expected syntax element is missing'}
      {' · '}{d.startLine + 1}:{d.startColumn + 1} – {d.endLine + 1}:{d.endColumn + 1}
    </button>)}
    {omitted > 0 && <p className="px-3">{omitted} more diagnostics omitted.</p>}
    <div className="flex gap-4 border-y border-line px-3 py-2 text-xs text-mint">
      <button onClick={() => setOpen(levels())}>Expand two levels</button>
      <button onClick={() => setOpen(new Set())}>Collapse all</button>
      <span className="text-muted">Named nodes</span>
    </div>
    {preview.map((node, index) => {
      parents.length = node.depth
      const visible = parents.every(Boolean)
      const expanded = open.has(index)
      parents.push(expanded)
      if (!visible) return null
      const branch = preview[index + 1]?.depth > node.depth
      const Icon = expanded ? ChevronDown : ChevronRight
      return <div key={index} className="flex items-center text-xs" style={{ paddingLeft: 4 + node.depth * 12 }}>
        {branch ? <button aria-expanded={expanded} className="p-2" aria-label={(expanded ? 'Collapse ' : 'Expand ') + node.type}
          onClick={() => {
            const next = new Set(open)
            if (expanded) next.delete(index)
            else next.add(index)
            setOpen(next)
          }}><Icon size={14} /></button> : <span className="w-[30px] shrink-0" />}
        <button className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 pr-3 text-left"
          onClick={() => reveal(node)}>
          <code className="break-all">{node.type}{node.hasError && ' · error'}</code>
          <span className="shrink-0 text-muted">L{node.startLine + 1}–{node.endColumn === 0 && node.endLine > node.startLine ? node.endLine : node.endLine + 1}</span>
        </button>
      </div>
    })}
  </>
}

export function SyntaxStructure({ file, reveal }: { file: SourceFile; reveal: Reveal }) {
  const { actions: { analysis } } = useRepositoryWorkspace()
  const run = useSyncExternalStore(analysis.subscribe, analysis.snapshot)
  const result = matchingSyntax(run, file)
  const [open, setOpen] = useState(location.hash === '#syntax')
  return <section className="syntax-pane" aria-label="Syntax Structure">
    <button className="flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold" aria-expanded={open}
      onClick={() => setOpen(!open)}>
      <ListTree size={16} className="text-mint" />Syntax Structure
      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
    </button>
    {open && <div className="syntax-scroll" key={run?.jobId}>
      {!result ? <p className="p-3">Run Analyze Loaded Files to inspect this file’s syntax.</p> :
        result.status === 'unsupported' ? <p className="p-3">Syntax parsing is not yet available for this language.</p> :
        result.status === 'failed' ? <p className="p-3">{result.language} parsing failed during {result.reason}. Run again to retry.</p> :
        <Preview result={result} reveal={reveal} />}
    </div>}
  </section>
}
