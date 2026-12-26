import { useRef, useState } from 'react'
import { CircleAlert, CircleCheck, GitBranch, Link2, X } from 'lucide-react'
import { repository } from '../../config/navigation'
import { parseGitHubUrl } from '../../utils/githubUrl'
import { RepositoryPreview } from './RepositoryPreview'
import folder from '../../folder.svg'

export function RepositoryInput() {
  const field = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [result, setResult] = useState<ReturnType<typeof parseGitHubUrl> | null>(null)

  function edit(next: string) {
    if (next.includes('@')) {
      setValue('')
      setResult({ ok: false, error: 'Use a GitHub homepage URL without credentials or SSH syntax.' })
      return
    }
    setValue(next)
    setResult(null)
  }

  function fill(next: string) {
    edit(next)
    field.current?.focus()
  }

  return <section className="panel repo" aria-labelledby="repo-title">
    <img alt="" src={folder} />
    <form noValidate onSubmit={event => {
      event.preventDefault()
      const checked = parseGitHubUrl(value)
      setResult(checked)
      if (!checked.ok) field.current?.focus()
    }}>
      <h2 id="repo-title"><GitBranch className="text-mint" size={22} />Analyze a GitHub repository</h2>
      <p>Enter a public GitHub repository URL to prepare your workspace for code analysis.</p>
      <label htmlFor="repository-url">Repository URL</label>
      <div className="url-row">
        <div className="url-field">
          <Link2 size={18} />
          <input id="repository-url" ref={field} type="text" inputMode="url" autoComplete="off"
            autoCapitalize="none" spellCheck={false} placeholder="https://github.com/owner/repository"
            value={value} aria-invalid={result?.ok === false} aria-describedby="url-feedback"
            onPaste={event => {
              event.preventDefault()
              const input = event.currentTarget
              const pasted = event.clipboardData.getData('text').trim()
              const next = value.slice(0, input.selectionStart ?? 0) + pasted + value.slice(input.selectionEnd ?? value.length)
              if (/[\r\n]/.test(next)) {
                setResult({ ok: false, error: 'Paste a single GitHub repository URL.' })
                return
              }
              edit(next)
            }}
            onChange={event => edit(event.target.value)} />
          {value && <button type="button" className="icon-button" aria-label="Clear URL" onClick={() => fill('')}><X /></button>}
        </div>
        <button className="button primary" type="submit">Check URL</button>
      </div>
      <div id="url-feedback" role="status" aria-atomic="true">
        {result && (result.ok
          ? <p className="valid"><CircleCheck size={16} />Valid GitHub repository URL.</p>
          : <p className="invalid"><CircleAlert size={16} />{result.error}</p>)}
      </div>
      {result?.ok
        ? <p className="text-[13px]">Only the format was checked. Existence, visibility and access are unverified.</p>
        : <div className="example">Try an example
            <button type="button" onClick={() => fill(repository)}>{repository.slice('https://github.com/'.length)}</button>
          </div>}
    </form>
    {result?.ok && <RepositoryPreview identity={result.identity} onClear={() => fill('')} />}
  </section>
}
