import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { ChartNoAxesColumn, Play } from 'lucide-react'
import { Link } from '../../components/Navigation'
import type { SourceRun } from '../../types/analysis'
import { summarizeEligibility } from '../../utils/fileEligibility'
import { formatSize } from '../../utils/repositoryFormat'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'
import { TreeAction } from '../repository/RepositoryTree'
import { SymbolSummary } from './SymbolSummary'
import { SyntaxSummary } from './SyntaxSummary'
import { AnalysisProgress } from './AnalysisProgress'
import { progressView } from './progress'

function Elapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [])
  return <span>{Math.max(0, (now - start) / 1000).toFixed(1)} s elapsed</span>
}

function percent(value: number) {
  return value > 0 && value < 0.01 ? '<0.01%' : Math.floor(value * 100) / 100 + '%'
}

function Summary({ run }: { run: SourceRun }) {
  const { totalProcessedBytes: bytes, processedFiles, languageDistribution } = run
  const metrics = [
    ['Files processed', processedFiles], ['Total lines', run.totalLines],
    ['Non-empty lines', run.nonEmptyLines], ['Processed size', bytes < 1024 ? bytes + ' B' : formatSize(bytes / 1024)],
  ] as const
  return <>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {metrics.map(([label, value]) => <div key={label} className="rounded-lg bg-raised p-3">
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="mt-1 text-lg font-semibold">{value.toLocaleString()}</dd>
      </div>)}
    </dl>
    <div>
      <h3>Eligible file coverage</h3>
      <p>{processedFiles} / {run.eligibleTreeFiles} eligible files · {percent(run.coverage)}{run.partial && ' · Partial coverage'}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-raised">
        <div className="h-full rounded-full bg-mint" style={{ width: run.coverage + '%' }} />
      </div>
    </div>
    {!!processedFiles && <div>
      <h3>Language distribution of processed files</h3>
      {Object.entries(languageDistribution).sort((a, b) => b[1] - a[1]).map(([language, count]) =>
        <div key={language} className="mt-2 flex items-center gap-3 text-xs">
          <span className="w-24">{language}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full rounded-full bg-mint" style={{ width: count * 100 / processedFiles + '%' }} />
          </div>
          <span className="w-28 text-right">{count} {count === 1 ? 'file' : 'files'} · {percent(count * 100 / processedFiles)}</span>
        </div>)}
    </div>}
  </>
}

export function SourceAnalysis({ compact = false }: { compact?: boolean }) {
  const { actions, metadata, tree: state, source } = useRepositoryWorkspace()
  const { analysis } = actions
  const run = useSyncExternalStore(analysis.subscribe, analysis.snapshot)
  const { tree } = state
  const eligible = useMemo(() => tree && summarizeEligibility(tree).eligible, [tree])
  const active = run?.status === 'statistics'
  const progress = run && {
    status: run.status, currentStep: '', totalFiles: run.queuedFiles,
    processedFiles: run.processedFiles + run.skippedFiles + run.failedFiles,
    percentage: Math.floor(run.progress), message: run.currentPath,
  }
  const start = !!source.files && !active && <button className={compact ? 'font-semibold text-mint' : 'button primary'}
    onClick={actions.analyze}><Play size={14} className="inline" /> {run ? 'Run Again' : 'Analyze Loaded Files'}</button>
  if (compact) return <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2 text-xs">
    <span>{source.files} loaded</span>{start}
    {progress && run && <>
      <span role="status">{progressView(progress)?.title}</span>
      {active ? <>
        <span className="min-w-0 flex-1 truncate">{progress.percentage}% · {run.currentPath}</span>
        <button className="text-mint" onClick={analysis.cancel}>Cancel Analysis</button>
      </> : <Link className="text-mint" href="/dashboard#source-analysis">{run.processedFiles} processed · {percent(run.coverage)} coverage · View results</Link>}
    </>}
  </div>
  return <section id="source-analysis" className="panel mt-6 grid min-w-0 grid-cols-1 gap-4 p-4 text-sm sm:p-6" aria-label="Source Analysis">
    <div>
      <h2 className="flex items-center gap-2"><ChartNoAxesColumn size={20} className="text-mint" />Source Analysis</h2>
      <p>Calculate source statistics for files currently loaded in your workspace.</p>
    </div>
    {metadata.status !== 'success' ? <p>Load a public GitHub repository to get started.</p> : !tree ?
      <div><TreeAction label="Load directory tree" /></div> : <>
      <div>
        <strong>{source.files} loaded source files</strong> · {eligible} eligible · {tree.totalFiles} known tree files
        {tree.partial && <p>Coverage is based on the available repository tree.</p>}
        {!source.files && <p>Open source files in File Explorer to prepare them for analysis.</p>}
      </div>
      {run && progress && <>
        <AnalysisProgress progress={progress} onCancel={analysis.cancel} />
        <div className="flex flex-wrap gap-x-4 text-muted">
          <span>{run.queuedFiles} queued</span><span>{run.processedFiles} processed</span>
          <span>{run.skippedFiles} skipped</span><span>{run.failedFiles} failed</span>
          {active ? <Elapsed start={run.startedAt} /> : <span>{run.durationMs.toFixed(1)} ms duration</span>}
        </div>
        {!active && <><Summary run={run} /><SymbolSummary run={run} /><SyntaxSummary run={run} /></>}
        {run.warnings.map((warning, i) => <p className="break-all" key={i}>
          <strong>{warning.filePath}</strong> {warning.message}
        </p>)}
      </>}
      <div className="flex flex-wrap gap-2">
        {start}
        <Link className="button" href="/explorer">Open File Explorer</Link>
        {run && !active && <button className="button" onClick={analysis.clear}>Clear Analysis Results</button>}
      </div>
    </>}
  </section>
}
