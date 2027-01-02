import { Search } from 'lucide-react'
import { Link } from '../../components/Navigation'
import { groups } from '../../services/analysis/symbols/symbolIndex'
import type { SourceRun } from '../../types/analysis'
import { issues } from '../../types/symbols'

export function SymbolSummary({ run }: { run: SourceRun }) {
  const { index, files } = run
  const counts = new Map(Object.entries(index.counts))
  return <section className="grid gap-3 border-t border-line pt-4" aria-label="Code Structure">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3>Code Structure</h3><p>Based on currently analyzed files.</p></div>
      <Link href="/explorer#symbols" className="button"><Search size={15} />Explore Symbols</Link>
    </div>
    <div><strong>{index.items.length.toLocaleString()} symbols</strong> · {index.files} files with symbols · {index.partial} partial
      {' · '}{index.failed} extraction failures · {index.durationMs.toFixed(2)} ms extracting</div>
    <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {Object.entries(groups).map(([group, kinds]) => {
        const n = kinds.reduce((sum, kind) => sum + (counts.get(kind) ?? 0), 0)
        return <div key={group} className="flex items-center gap-3 text-xs">
          <span className="w-24">{group === 'Types' ? 'Type aliases' : group}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full rounded-full bg-mint" style={{ width: n * 100 / (index.items.length || 1) + '%' }} />
          </div>
          <span className="w-10 text-right">{n}</span>
        </div>
      })}
    </div>
    {!!(index.partial + index.failed) && <details><summary>Partial symbol coverage · Show up to 50 warnings</summary>
    {files.filter(f => f.symbols.status === 'partial' || f.symbols.status === 'failed').slice(0, 50).map(({ path, symbols }) => symbols.status === 'partial' || symbols.status === 'failed'
      ? <p className="break-all text-xs" key={path}><bdi>{path}</bdi> · {'warnings' in symbols
        ? symbols.warnings.map(w => issues[w]).join(' ') : 'Extraction failed. Run again to retry.'}</p> : null)}</details>}
  </section>
}
