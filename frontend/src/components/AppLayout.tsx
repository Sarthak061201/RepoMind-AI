import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowUpRight, Globe, Laptop, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from 'lucide-react'
import { groups, repository, type Route } from '../config/navigation'
import type { PreferenceControls } from '../hooks/usePreferences'
import { Brand, External, icons, Link, modeLabel } from './Navigation'
import { appConfig } from '../config/app.config'

function Navigation({ current }: { current?: Route }) {
  return <nav aria-label="Main navigation">
    {groups.map(group => <section key={group.label} aria-label={group.label}>
      <h2>{group.label}</h2>
      {group.items.map(item => {
        const Icon = icons[item.path]
        return <Link key={item.path} href={item.path} aria-label={item.title}
          aria-current={current === item ? 'page' : undefined}>
          <Icon size={18} /><span>{item.title}</span>
        </Link>
      })}
      {group.label === 'System' && <External href={repository} aria-label="GitHub Repository">
        <ArrowUpRight size={18} /><span>GitHub Repository</span>
      </External>}
    </section>)}
  </nav>
}

interface LayoutProps {
  route?: Route
  preferences: PreferenceControls
  children: ReactNode
}

export default function AppLayout({ route, preferences, children }: LayoutProps) {
  const drawer = useRef<HTMLDialogElement>(null)
  const menu = useRef<HTMLButtonElement>(null)
  const collapsed = preferences.sidebar === 'collapsed'
  const themeLabel = preferences.light ? 'Switch to dark theme' : 'Switch to light theme'
  const ModeIcon = appConfig.executionMode === 'browser' ? Globe : Laptop
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar'

  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)')
    const close = () => drawer.current?.close()
    desktop.addEventListener('change', close)
    window.addEventListener('popstate', close)
    return () => {
      desktop.removeEventListener('change', close)
      window.removeEventListener('popstate', close)
    }
  }, [])

  return <div className={collapsed ? 'shell compact' : 'shell'}>
    <a href="#content" className="skip">Skip to content</a>
    <aside className="rail">
      <div className="rail-head"><Brand /></div>
      <Navigation current={route} />
      <button className="collapse-control" title={label} aria-label={label} aria-expanded={!collapsed}
        onClick={() => preferences.update({ sidebar: collapsed ? 'expanded' : 'collapsed' })}>
        {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        <span>{label}</span>
      </button>
    </aside>
    <dialog className="drawer" ref={drawer} aria-label="Workspace navigation"
      onClose={() => menu.current?.focus()}
      onClick={event => {
        const target = event.target as HTMLElement
        if (target === drawer.current || target.closest('a')) drawer.current?.close()
      }}>
      <div className="min-h-full">
        <div className="rail-head"><Brand />
          <button className="icon-button" aria-label="Close menu" onClick={() => drawer.current?.close()}><X /></button>
        </div>
        <Navigation current={route} />
      </div>
    </dialog>
    <div className="workspace">
      <header className="topbar">
        <button className="icon-button menu-button" ref={menu} aria-label="Open menu" aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}><Menu /></button>
        <div className="crumb"><span>Workspace</span>{route?.title ?? 'Not found'}</div>
        <div className="mode"><ModeIcon size={15} />{modeLabel}</div>
        <button className="icon-button" aria-label={themeLabel} title={themeLabel}
          onClick={() => preferences.update({ theme: preferences.light ? 'dark' : 'light' })}>
          {preferences.light ? <Moon /> : <Sun />}
        </button>
        <External href={repository} className="github" aria-label="GitHub Repository" title="GitHub Repository">
          <span>GitHub</span><ArrowUpRight size={16} />
        </External>
      </header>
      <main id="content" tabIndex={-1}>
        {!preferences.stored && <p role="status">Storage unavailable. Changes apply to this session only.</p>}
        {children}
      </main>
    </div>
  </div>
}
