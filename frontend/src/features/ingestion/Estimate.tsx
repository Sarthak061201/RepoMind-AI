import { useMemo, useState, useSyncExternalStore } from 'react'
import { Folder, Play } from 'lucide-react'
import { quotaError, reserve, sharedLimits, subscribeLimits } from '../../services/github/githubClient'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'

export function Estimate({ previous }: { previous?: string }) {
  const { actions, source, tree: { tree }, mode } = useRepositoryWorkspace()
  const [scope, setScope] = useState(previous ?? '')
  const [hidden, setHidden] = useState(false)
  const [revision, refresh] = useState(0)
  const resume = previous === scope
  const limits = useSyncExternalStore(subscribeLimits, sharedLimits)
  const plan = useMemo(() => actions.plan(scope, resume), [actions, scope, resume, tree, source, limits, revision])
  if (!tree || !plan) return null
  const { remaining, hits, bytes, supported, queue, limited, requests, needed } = plan
  const reset = quotaError()?.retryAt ?? limits?.resetAt
  const github = mode === 'github'
  const label = resume ? 'Continue Analysis' : scope ? 'Analyze Selected Folder' : 'Analyze Repository'
  if (hidden) return <button className="button justify-self-start" onClick={() => setHidden(false)}>Review analysis estimate</button>
  return <section className="grid min-w-0 grid-cols-1 gap-3 rounded-xl bg-raised p-4" aria-label="Analysis estimate">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3>{resume ? 'Remaining work' : 'Analysis estimate'}</h3>
      {!!tree.totalDirectories && <label className="flex min-w-0 items-center gap-2 text-xs">
        <Folder size={15} />Scope
        <select aria-label="Scope" className="max-w-52 min-w-0 rounded-md border border-line bg-raised p-2" value={scope}
          onChange={event => setScope(event.target.value)}>
          <option value="">Entire repository</option>
          {tree.nodes.filter(n => n.type === 'directory').map(n => <option key={n.path} value={n.path}>{n.path}</option>)}
        </select>
      </label>}
    </div>
    <div>
      <strong>{queue.length} of {remaining} {resume ? 'remaining' : 'eligible'} files within budget</strong>
      <p>{bytes.toLocaleString()} eligible bytes · {hits} cached · {supported} with grammar support</p>
      <p>Python, JavaScript, TypeScript and TSX receive syntax analysis. Other eligible text receives statistics.</p>
      {github && <p>Up to {requests} GitHub requests planned · {needed} needed for all · {limits?.remaining ?? 'Unknown'} remaining.
        {' '}We reserve {reserve} requests for browsing when quota is known.</p>}
    </div>
    {limited && <p role="status" className="warning">GitHub quota may limit coverage. Use a local ZIP for more coverage. Switching clears this workspace.
      {reset && ' Check again after ' + new Date(reset).toLocaleString() + '.'}</p>}
    {remaining > queue.length + Math.max(0, needed - plan.capacity) && <p>Processing limits leave some files outside this plan.</p>}
    {resume && !remaining && <p>All known eligible files in this scope have statistics.</p>}
    <div className="flex flex-wrap gap-2">
      {!!queue.length && <button className="button primary" onClick={() => actions.analyzeRepository(scope, resume, requests)}>
        <Play size={15} />{limited && !resume ? 'Analyze available files' : label}
      </button>}
      {limited && <>
        <button className="button" onClick={() => refresh(n => n + 1)}>Check budget</button>
        <button className="button" onClick={() => { actions.switchMode('zip'); window.scrollTo(0, 0) }}>Upload a local ZIP</button>
        <button className="button" onClick={() => setHidden(true)}>Cancel</button>
      </>}
      {resume && <p>Continue keeps successful files. Clear analysis results to start over.</p>}
    </div>
  </section>
}
