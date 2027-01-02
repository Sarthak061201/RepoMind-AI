import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Copy, FileCode2, X } from 'lucide-react'
import type { RepositoryTree } from '../../types/repositoryTree'
import type { SourceFile } from '../../types/source'
import type { SourceState } from '../../services/github/sourceService'
import { summarizeEligibility } from '../../utils/fileEligibility'

export function SourceSummary({ tree, state }: { tree: RepositoryTree; state: SourceState }) {
  const counts = useMemo(() => summarizeEligibility(tree), [tree])
  return <div className="source-summary">
    <div className="flex flex-wrap justify-between gap-2">
      <strong>{tree.partial && 'Partial · '}{counts.eligible.toLocaleString()} eligible by name and size</strong>
      <span>{state.files} cached · {state.bytes.toLocaleString()} bytes</span>
    </div>
    <p>Excluded by category · {Object.entries(counts).filter(([key]) => key !== 'eligible' && (key !== 'invalid' || counts.invalid))
      .map(([key, count]) => count + ' ' + key).join(' · ')}</p>
    <p>{tree.treeSha ? 'Select an uncached file to request it from GitHub.' : 'Select a file to read it locally.'} Filename checks can miss embedded credentials.</p>
  </div>
}

interface Props {
  state: SourceState
  onClose: () => void
  onCancel: () => void
  onRetry: () => void
}

export function SourcePreview({ state, onClose, onCancel, onRetry }: Props) {
  const retryAt = state.status === 'error' ? state.error.retryAt : undefined
  const [ready, setReady] = useState<number>()
  useEffect(() => {
    if (!retryAt) return
    const timer = setTimeout(() => setReady(retryAt), retryAt - Date.now())
    return () => clearTimeout(timer)
  }, [retryAt])
  if (!state.node) return null
  return <section className="source-preview" aria-label="Source preview" tabIndex={-1}
    onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
    <header>
      <button className="button back-files" onClick={onClose}><ArrowLeft size={15} />Back to files</button>
      <div className="flex items-center gap-2">
        <FileCode2 className="shrink-0 text-mint" size={18} />
        <h3>{state.node.name}</h3>
        <button className="icon-button close-source ml-auto" aria-label="Close preview" onClick={onClose}><X /></button>
      </div>
      <p>{state.node.path}</p>
    </header>
    {state.status === 'success' ? <SourceText key={state.file.path} file={state.file} cached={state.cached} /> :
      <div className="p-4">
        <p role={state.status === 'error' ? 'alert' : 'status'}>
          {state.status === 'blocked' && state.message}
          {state.status === 'loading' && 'Loading source...'}
          {state.status === 'expired' && 'This file is no longer in memory. Reload it to continue.'}
          {state.status === 'cancelled' && 'Source request cancelled.'}
          {state.status === 'error' && state.error.message}
          {retryAt && ' Retry after ' + new Date(retryAt).toLocaleString()}
        </p>
        {state.status === 'expired' && <button className="button mt-3" onClick={onRetry}>Reload Source</button>}
        {state.status === 'loading' && <button className="button mt-3" onClick={onCancel}>Cancel request</button>}
        {(state.status === 'error' || state.status === 'cancelled') &&
          <button className="button mt-3" disabled={!!retryAt && ready !== retryAt} onClick={onRetry}>Retry file</button>}
      </div>}
  </section>
}

function SourceText({ file, cached }: { file: SourceFile; cached: boolean }) {
  const [copy, setCopy] = useState('')
  const [page, setPage] = useState(0)
  // Limit layout work for very long lines and newline-heavy files.
  const chunks = useMemo(() => {
    const result: string[] = []
    for (let start = 0; start < file.content.length;) {
      let end = Math.min(start + 32768, file.content.length)
      if (end < file.content.length) {
        const lastBreak = file.content.lastIndexOf('\n', end - 1)
        if (lastBreak > end - 8192) end = lastBreak + 1
        else if (/[\uD800-\uDBFF\r]/.test(file.content[end - 1])) end--
      }
      result.push(file.content.slice(start, end))
      start = end
    }
    return result
  }, [file])

  async function copyContents() {
    try {
      await navigator.clipboard.writeText(file.content)
      setCopy('Copied')
    } catch {
      setCopy('Clipboard unavailable')
    }
  }

  return <>
    <div className="source-info">
      <span role="status">{cached && 'Cached · '}{file.inferredLanguage || 'Text'} · {file.sizeBytes.toLocaleString()} bytes
        {' · '}{file.lineCount.toLocaleString()} {file.lineCount === 1 ? 'line' : 'lines'}</span>
      <button className="button" onClick={copyContents}><Copy size={14} />Copy contents</button>
      {copy && <span role="status">{copy}</span>}
    </div>
    {file.sizeBytes === 0 ? <p className="p-4">This file is empty.</p> :
      <pre tabIndex={0} key={page} aria-label="Read-only source">{chunks[page]}</pre>}
    {chunks.length > 1 && <div className="source-info">
      <button className="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <span role="status">Part {page + 1} of {chunks.length}</span>
      <button className="button" disabled={page === chunks.length - 1} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </>
}
