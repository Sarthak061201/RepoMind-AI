import { useRef, useState } from 'react'
import { FileArchive, GitBranch, Upload } from 'lucide-react'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'
import { zipLimits } from '../../services/ingestion/ingestionLimits'
import { RepositoryInput } from '../repository/RepositoryInput'
import { RepositoryTree } from '../repository/RepositoryTree'

export function RepositoryImport() {
  const { actions, mode, archive, inspecting, error, tree } = useRepositoryWorkspace()
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  return <>
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Repository source">
      {(['github', 'zip'] as const).map(kind => <button key={kind} aria-pressed={mode === kind}
        className={mode === kind ? 'button primary' : 'button'} onClick={() => actions.switchMode(kind)}>
        {kind === 'github' ? <><GitBranch size={16} />GitHub Repository</> : <><FileArchive size={16} />Upload ZIP</>}
      </button>)}
    </div>
    {(archive || tree.tree) && <p className="mb-3 text-xs text-muted">Switching sources clears the current workspace.</p>}
    {mode === 'github' ? <RepositoryInput /> : <section className="panel repo">
      <h2><FileArchive size={21} className="text-mint" />Local ZIP repository</h2>
      <p>Your archive is processed locally in this browser. Its contents are never uploaded to a server.</p>
      <input ref={input} type="file" hidden accept=".zip,application/zip" aria-label="Choose ZIP archive"
        onChange={event => {
          const file = event.target.files?.[0]
          if (file) actions.choose(file)
          event.target.value = ''
        }} />
      {!tree.tree && !inspecting && <div className={'my-5 grid justify-items-center gap-3 rounded-xl border border-dashed p-6 text-center text-sm ' +
        (drag ? 'border-mint bg-raised' : 'border-line')}
        onDragOver={event => { event.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={event => {
          event.preventDefault()
          setDrag(false)
          const file = event.dataTransfer.files[0]
          if (file) actions.choose(file)
        }}>
        <Upload size={24} className="text-mint" />
        <strong>Drop a ZIP archive here</strong>
        <p>Up to {zipLimits.upload / 1024 ** 2} MiB · {zipLimits.files.toLocaleString()} files · No encrypted archives</p>
        <button className="button" onClick={() => input.current?.click()}>Browse files</button>
      </div>}
      {error && <p className="invalid" role="alert">{error}</p>}
      {archive && <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <strong role="status" className="min-w-0 break-all"><bdi>{archive.name}</bdi> · {archive.size.toLocaleString()} bytes</strong>
        {inspecting ? <><span role="status">Inspecting ZIP structure…</span>
          <button className="button" onClick={actions.cancelImport}>Cancel import</button></> :
          !tree.tree && <button className="button primary" onClick={actions.loadZip}>Load ZIP Repository</button>}
        <button className="button" onClick={actions.clear}>Clear archive</button>
      </div>}
      {tree.tree && <RepositoryTree />}
    </section>}
  </>
}
