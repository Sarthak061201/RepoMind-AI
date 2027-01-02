import { SourceAnalysis } from '../features/analysis/SourceAnalysis'
import { ChevronRight, LockKeyhole } from 'lucide-react'
import { tools } from '../config/navigation'
import { icons, Link } from '../components/Navigation'
import { RepositoryImport } from '../features/ingestion/RepositoryImport'

export default function DashboardPage() {
  return <>
    <h1>Repository Dashboard</h1>
    <p className="intro">Choose a public repository or local ZIP you are authorized to analyze.</p>
    <RepositoryImport />
    <SourceAnalysis />
    <div className="dashboard-grid">
      <section>
        <h2>Workspace tools</h2>
        <div className="panel rows">
          {tools.map(tool => {
            const Icon = icons[tool.path]
            return <Link key={tool.path} href={tool.path}>
              <span className="tool-icon"><Icon size={20} /></span>
              <div><h3>{tool.title}</h3><p>{tool.description}</p></div>
              {tool.path === '/explorer' || tool.path === '/graph' ? <span className="ml-auto text-mint">Open</span> : <span className="badge">Planned</span>}<ChevronRight size={16} />
            </Link>
          })}
        </div>
      </section>
      <section>
        <h2>Workspace privacy</h2>
        <aside className="privacy">
          <LockKeyhole size={17} className="text-mint" />
          <div><h3>Browser privacy</h3>
            <p>ZIP contents stay in this browser. GitHub retrieval uses public API requests. Clear the workspace to discard source and results.</p>
          </div>
        </aside>
      </section>
    </div>
  </>
}
