import { lazy, Suspense, useLayoutEffect, useSyncExternalStore } from 'react'
import { ArrowLeft, FileQuestion } from 'lucide-react'
import { appConfig } from './config/app.config'
import { findRoute } from './config/navigation'
import { usePreferences } from './hooks/usePreferences'
import AppLayout from './components/AppLayout'
import { icons, Link } from './components/Navigation'
import LandingPage from './pages/LandingPage'
import DashboardPage from './pages/DashboardPage'
import SettingsPage from './pages/SettingsPage'
import HelpPage from './pages/HelpPage'

const GraphPage = lazy(() => import('./pages/GraphPage'))
const ExplorerPage = lazy(() => import('./pages/ExplorerPage'))

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener('repomind:navigate', onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener('repomind:navigate', onChange)
  }
}

export default function App() {
  const path = useSyncExternalStore(subscribe, () => location.pathname)
  const preferences = usePreferences()
  const route = findRoute(path)

  useLayoutEffect(() => {
    document.title = path === '/' ? appConfig.appName + ' | Repository intelligence'
      : (route?.title ?? '404 · Page not found') + ' | ' + appConfig.appName
    if (path === '/dashboard' && location.hash === '#source-analysis') {
      document.getElementById('source-analysis')?.scrollIntoView({ block: 'center' })
    } else window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
  }, [path, route])

  if (path === '/') return <LandingPage />
  const Icon = route ? icons[route.path] : FileQuestion

  function page() {
    switch (route?.path) {
      case '/graph': return <Suspense fallback={<p role="status">Opening graph...</p>}><GraphPage /></Suspense>
      case '/dashboard': return <DashboardPage />
      case '/explorer': return <Suspense fallback={<p role="status">Opening explorer...</p>}>
        <ExplorerPage preferences={preferences} />
      </Suspense>
      case '/settings': return <SettingsPage preferences={preferences} />
      case '/help': return <HelpPage />
      default: return <section className="feature panel">
        <Icon size={36} className="text-mint" />
        <span className="badge">{route ? 'Planned feature' : '404'}</span>
        <h1>{route?.title ?? 'Page not found'}</h1>
        <p>{route?.description ?? 'This address does not match a workspace page.'}</p>
        <Link className="button" href="/dashboard"><ArrowLeft size={16} />Back to dashboard</Link>
      </section>
    }
  }

  return <AppLayout route={route} preferences={preferences}>{page()}</AppLayout>
}
