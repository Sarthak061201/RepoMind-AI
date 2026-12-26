import { Boxes, GitFork, Layers, Radar, ShieldCheck } from 'lucide-react'
import stack from './stack.svg'
import { appConfig } from './config/app.config'

const capabilities = [
  { icon: Boxes, title: 'GitHub repository analysis', detail: 'Explore public repositories in your browser with privacy-conscious processing.' },
  { icon: GitFork, title: 'Interactive dependency maps', detail: 'Follow imports and connections between files and modules.' },
  { icon: Radar, title: 'Change-impact analysis', detail: 'See which parts of a project a proposed edit could affect.' },
  { icon: ShieldCheck, title: 'Local AI assistance', detail: 'Check optional explanations against the source lines they cite.' },
]

export default function App() {
  return (
    <>
      <header className="border-b border-line">
        <div className="wrap flex h-20 items-center justify-between">
          <div className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <Layers className="text-mint" size={30} aria-hidden />
            <span>{appConfig.appName.endsWith(' AI')
              ? <>{appConfig.appName.slice(0, -2)}<span className="text-mint">AI</span></>
              : appConfig.appName}</span>
          </div>
          <span className="flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1.5 text-xs text-slate-300">
            <span className="size-1.5 rounded-full bg-amber-300" />
            Under development
          </span>
        </div>
      </header>
      <main className="wrap pb-16">
        <section className="grid items-center py-12 md:grid-cols-[55%_45%] lg:py-16">
          <div>
            <p className="label mb-5 text-mint">Local-first repository intelligence</p>
            <h1 className="font-semibold">
              Understand your<br />codebase <span className="text-mint">before<br />you change it.</span>
            </h1>
            <p className="mt-6 max-w-[52ch] leading-relaxed text-muted lg:text-lg">
              Explore GitHub repositories, visualize dependencies and understand
              how code changes affect your application.
            </p>
          </div>
          <img src={stack} alt="" className="mx-auto w-full max-w-[490px] max-md:mt-6 max-md:w-64" />
        </section>
        <section>
          <h2 className="label mb-5 flex items-center gap-5 text-slate-300 after:h-px after:flex-1 after:bg-line">
            Planned capabilities
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {capabilities.map(({ icon: Icon, title, detail }) => (
              <li key={title} className="rounded-xl border border-line bg-panel p-5 xl:p-6">
                <Icon className="mb-5 text-sky" size={26} strokeWidth={1.6} aria-hidden />
                <h3 className="font-semibold tracking-tight">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{detail}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  )
}
