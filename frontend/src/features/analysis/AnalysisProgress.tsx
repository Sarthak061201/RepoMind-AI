import type { AnalysisProgress as Progress } from '../../types/analysis'
import { progressView } from './progress'

interface Props {
  progress: Progress
  onCancel?: () => void
}

export function AnalysisProgress({ progress, onCancel }: Props) {
  const view = progressView(progress)
  if (!view) return null
  return <section aria-label="Analysis progress" className="panel p-5">
    <div role={progress.status === 'failed' ? 'alert' : 'status'} aria-atomic="true">
      <h3>{view.title}</h3>
      <p>{view.files}{view.active && view.percentage !== undefined && ` · ${view.percentage}%`}</p>
      {view.message && <p>{view.message}</p>}
    </div>
    {view.active && <>
      <progress aria-label={view.title} className="my-3 block w-full accent-mint"
        max={100} value={view.percentage} />
      {onCancel && <button type="button" className="button" onClick={onCancel}>Cancel analysis</button>}
    </>}
  </section>
}
