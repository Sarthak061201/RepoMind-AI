import { ChevronRight, History, LockKeyhole } from 'lucide-react'
import { tools } from '../config/navigation'
import { icons, Link } from '../components/Navigation'
import { RepositoryInput } from '../features/repository/RepositoryInput'

export default function DashboardPage() {
  return <>
    <h1>Repository Dashboard</h1>
    <p className="intro">Explore source files, understand dependencies and assess the impact of code changes.</p>
    <RepositoryInput />
    <div className="dashboard-grid">
      <section>
        <h2>Workspace tools</h2>
        <div className="panel rows">
          {tools.map(tool => {
            const Icon = icons[tool.path]
            return <Link key={tool.path} href={tool.path}>
              <span className="tool-icon"><Icon size={20} /></span>
              <div><h3>{tool.title}</h3><p>{tool.description}</p></div>
              <span className="badge">Planned</span><ChevronRight size={16} />
            </Link>
          })}
        </div>
      </section>
      <section>
        <h2>Recent repositories</h2>
        <div className="panel recent">
          <History size={27} strokeWidth={1.5} />
          <h3>No repositories analyzed yet.</h3>
          <p>Recent projects will appear here once analysis is available.</p>
        </div>
        <aside className="privacy">
          <LockKeyhole size={17} className="text-mint" />
          <div><h3>Browser privacy</h3>
            <p>Browser mode is designed to process code on your device. Fetching repositories will still require requests to GitHub.</p>
          </div>
        </aside>
      </section>
    </div>
  </>
}
