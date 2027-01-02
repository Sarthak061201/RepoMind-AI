import { ArrowUpRight, BookOpen } from 'lucide-react'
import { External } from '../components/Navigation'
import { resources } from '../config/navigation'

const questions = [
  ['What is RepoMind AI?', 'A workspace being built to help developers explore code, trace dependencies and understand the possible impact of changes.'],
  ['What is browser mode?', 'The default mode loads public GitHub metadata directly in your browser without a local server or login.'],
  ['What is local mode?', 'A configuration for a locally run FastAPI service. It currently provides project information and health checks. Larger projects and private inputs are planned.'],
  ['Which GitHub URLs can I check?', 'Use https://github.com/owner/repository or github.com/owner/repository. A www prefix, trailing slash or .git suffix is fine. Use the homepage without file paths, queries or fragments.'],
  ['What does Load Repository do?', 'It checks the URL locally, then requests public details, activity and topics from GitHub. The example only fills the field. Refresh metadata requests a fresh copy.'],
  ['Where does my URL go?', 'Submitting sends the owner and name to GitHub. Up to 20 results stay in dashboard memory for five minutes of reuse. Clear or leave the dashboard to discard them. Copy URL saves the address to your clipboard.'],
  ['Why did a load fail?', 'Check the URL, public access and your connection. GitHub limits requests by network address. Wait until the indicated time before retrying a limited request.'],
  ['Is repository analysis available?', 'No. Loading metadata does not download source files or start analysis.'],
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
