import { useMemo, useState } from 'react'
import { Link } from '../../components/Navigation'
import type { SourceRun } from '../../types/analysis'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'

function ratio(n: number, total: number) {
  return total ? n + ' / ' + total + ' (' + Math.floor(n * 10000 / total) / 100 + '%)' : '0 / 0 (none available)'
}

export function SyntaxSummary({ run }: { run: SourceRun }) {
  const { tree: { tree }, actions } = useRepositoryWorkspace()
  const [limit, setLimit] = useState(100)
  const nodes = useMemo(() => new Map(tree?.nodes.map(n => [n.path, n])), [tree])
  const s = run.syntax
  if (!tree || tree.repositoryId !== run.repositoryId || tree.treeSha !== run.treeSha) return null
  return <section aria-label="Syntax Analysis" className="grid min-w-0 grid-cols-1 gap-3 border-t border-line pt-4">
    <div>
      <h3>Syntax Analysis</h3>
      <p>{run.queuedFiles} planned · {s.parsed} parsed ({s.recovered} with errors) · {s.unsupported} unsupported
        {' · '}{s.failed} parser failures · {run.skippedFiles + run.failedFiles} skipped before parsing</p>
      {run.progress < 100 && <p>{run.queuedFiles - run.processedFiles - run.failedFiles - run.skippedFiles} unfinished</p>}
    </div>
    <dl className="grid gap-3 rounded-lg bg-raised p-3 sm:grid-cols-3">
      <div><dt className="text-xs text-muted">Planned supported files parsed</dt><dd>{ratio(s.parsed, s.supportedLoaded)}</dd></div>
      <div><dt className="text-xs text-muted">Known supported files parsed</dt><dd>{ratio(s.parsed, s.supportedTree)}</dd></div>
      <div><dt className="text-xs text-muted">Eligible files with grammar support</dt><dd>{ratio(s.supportedTree, run.eligibleTreeFiles)}</dd></div>
    </dl>
    <p>{s.visited.toLocaleString()} nodes visited{s.incomplete && ' (partial traversal)'} · {s.parseMs.toFixed(2)} ms parsing
      {Object.entries(s.byLanguage).map(([name, group]) =>
        <span className="ml-3 inline-block" key={name}>{name} {group.parsed}/{group.loaded} parsed</span>)}</p>
    {tree.partial && <p>Coverage uses the available portion of the tree.</p>}
    {!!run.files.length && <div className="max-h-60 overflow-auto">
      {run.files.slice(0, limit).map(({ path, blobSha, parsing }) => {
        const node = nodes.get(path)
        const label = parsing.status === 'parsed-with-errors' ? 'Parsed with errors' :
          parsing.status === 'failed' ? 'Failed (' + parsing.reason + ')' :
          parsing.status === 'unsupported' ? 'Unsupported' : 'Parsed'
        return <div key={path} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2 text-xs">
          <bdi className="min-w-0 flex-auto break-all font-mono">{path}</bdi>
          <span>{label}</span>
          {node && node.sha === blobSha && <Link className="text-mint hover:underline" href="/explorer#syntax" aria-label={'Inspect ' + path}
            onClick={event => {
              if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) void actions.select(node, true)
            }}>Inspect</Link>}
        </div>
      })}
      {limit < run.files.length && <button className="button" onClick={() => setLimit(limit + 100)}>Show more files</button>}
    </div>}
  </section>
}
