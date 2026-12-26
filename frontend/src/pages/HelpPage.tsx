import { ArrowUpRight, BookOpen } from 'lucide-react'
import { External } from '../components/Navigation'
import { resources } from '../config/navigation'

const questions = [
  ['What is RepoMind AI?', 'A workspace being built to help developers explore code, trace dependencies and understand the possible impact of changes.'],
  ['What is browser mode?', 'The default mode. The goal is to analyze public repositories on your device, with GitHub requests to retrieve files.'],
  ['What is local mode?', 'A configuration for a locally run FastAPI service. It currently provides project information and health checks. Larger projects and private inputs are planned.'],
  ['Is repository analysis available?', 'No. You can explore the workspace and customize the interface. Import and analysis are still in development.'],
  ['Do I need an AI model?', 'No. Core functionality is independent of AI. Local AI assistance is planned as an optional addition.'],
  ['Where can I follow development?', 'Use the project repository and development roadmap links on this page.'],
]

export default function HelpPage() {
  return <>
    <h1>Help &amp; documentation</h1>
    <p className="intro">Find project resources and learn what the workspace supports today.</p>
    <div className="dashboard-grid help">
      <section><h2>Frequently asked questions</h2>
        <div className="panel rows">
          {questions.map(([question, answer]) => <details key={question}>
            <summary>{question}</summary><p>{answer}</p>
          </details>)}
        </div>
      </section>
      <section><h2>Project resources</h2>
        <div className="panel rows">
          {resources.map(([name, url]) => <External href={url} key={url}>
            <BookOpen size={17} />{name}<ArrowUpRight className="ml-auto" size={16} />
          </External>)}
        </div>
      </section>
    </div>
  </>
}
