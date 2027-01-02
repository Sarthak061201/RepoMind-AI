import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CircleCheck, GitBranch, LoaderCircle, Link2, X } from 'lucide-react'
import { repository } from '../../config/navigation'
import { createRepositoryService, type MetadataState } from '../../services/github/repositoryService'
import { createTreeService, type TreeState } from '../../services/github/repositoryTreeService'
import { RepositoryOverview } from './RepositoryOverview'
import { RepositoryPreview } from './RepositoryPreview'
import folder from '../../folder.svg'

export function RepositoryInput() {
  const field = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [validation, setValidation] = useState<string>()
  const [state, setState] = useState<MetadataState>({ status: 'idle' })
  const [tree, setTree] = useState<TreeState>({ status: 'idle' })
  const [trees] = useState(() => createTreeService(setTree))
  useEffect(() => trees.stop, [trees])
  const [service] = useState(() => createRepositoryService(next => {
    trees.reset()
    setState(next)
  }))
  useEffect(() => service.stop, [service])
  const loading = state.status === 'loading'

  function edit(next: string) {
    if (!next) trees.reset(true)
    service.reset(!next)
    if (next.includes('@')) {
      setValue('')
      setValidation('Use a GitHub homepage URL without credentials or SSH syntax.')
      return
    }
    setValue(next)
    setValidation(undefined)
  }

  function fill(next: string) {
    edit(next)
    field.current?.focus()
  }

  return <section className="panel repo" aria-labelledby="repo-title">
    <img alt="" src={folder} />
    <form noValidate onSubmit={event => {
      event.preventDefault()
      if (loading) return
      const error = service.load(value)
      setValidation(error)
      if (error) field.current?.focus()
    }}>
      <h2 id="repo-title"><GitBranch className="text-mint" size={22} />Load a GitHub repository</h2>
      <p>Submitting sends the owner and repository name to GitHub for public metadata.</p>
      <label htmlFor="repository-url">Repository URL</label>
      <div className="url-row">
        <div className="url-field">
          <Link2 size={18} />
          <input id="repository-url" ref={field} type="text" inputMode="url" autoComplete="off"
            autoCapitalize="none" spellCheck={false} placeholder="https://github.com/owner/repository"
            value={value} aria-invalid={!!validation} aria-describedby="url-feedback"
            onPaste={event => {
              event.preventDefault()
              const input = event.currentTarget
              const pasted = event.clipboardData.getData('text').trim()
              const next = value.slice(0, input.selectionStart ?? 0) + pasted + value.slice(input.selectionEnd ?? value.length)
              if (/[\r\n]/.test(next)) {
                service.reset()
                setValidation('Paste a single GitHub repository URL.')
                return
              }
              edit(next)
            }}
            onChange={event => edit(event.target.value)} />
          {value && <button type="button" className="icon-button" aria-label="Clear URL" onClick={() => fill('')}><X /></button>}
        </div>
        <button className="button primary" disabled={loading} type="submit">
          {loading ? <><LoaderCircle size={16} className="animate-spin" />Loading...</> : 'Load Repository'}
        </button>
      </div>
      <div id="url-feedback" role="status" aria-atomic="true">
        {validation && <p className="invalid"><CircleAlert size={16} />{validation}</p>}
        {loading && <p className="mt-3">Retrieving repository information from GitHub...</p>}
        {state.status === 'cancelled' && <p className="mt-3">Request cancelled.</p>}
        {state.status === 'success' && <>
          <p className="valid"><CircleCheck size={16} />Repository loaded successfully</p>
          <p className="text-[13px]">Repository information retrieved from GitHub. Source code analysis is coming in a future update.</p>
        </>}
      </div>
      {loading && <button className="button mt-2" type="button" onClick={service.cancel}>Cancel</button>}
      {state.status === 'error' && <div role="alert">
        <p className="invalid">{state.error.message}</p>
        {state.error.retryAt && <p>Retry after {new Date(state.error.retryAt).toLocaleString()}</p>}
        <Retry key={state.error.retryAt} until={state.error.retryAt} onRetry={() => service.load(value, true)} />
      </div>}
      {(state.status === 'idle' || state.status === 'cancelled') &&
        <div className="example">Try an example
          <button type="button" onClick={() => fill(repository)}>{repository.slice('https://github.com/'.length)}</button>
        </div>}
    </form>
    {(loading || state.status === 'error') &&
      <RepositoryPreview identity={state.identity} onClear={() => fill('')} />}
    {state.status === 'success' && <RepositoryOverview details={state.details}
      onSourceQuota={limits => setTree(previous => ({ ...previous, limits }))}
      treeState={tree} onLoadTree={refresh => void trees.load(state.details, refresh)} onCancelTree={trees.cancel}
      limits={tree.limits === undefined ? state.limits : tree.limits} metadataCached={!state.limits}
      onRefresh={() => service.load(value, true)} onClear={() => fill('')} />}
  </section>
}

function Retry({ until, onRetry }: { until?: number; onRetry: () => void }) {
  const [waiting, setWaiting] = useState(() => !!until && until > Date.now())
  useEffect(() => {
    if (!until) return
    const timer = setTimeout(() => setWaiting(false), until - Date.now())
    return () => clearTimeout(timer)
  }, [until])
  return <button type="button" className="button mt-2" disabled={waiting} onClick={onRetry}>Retry</button>
}
