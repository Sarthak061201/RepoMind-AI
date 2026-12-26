import type { ComponentProps } from 'react'
import { CircleHelp, FolderTree, GitFork, Layers, LayoutDashboard, MessageSquareText, Radar, Settings, ShieldCheck, type LucideIcon } from 'lucide-react'
import { appConfig } from '../config/app.config'
import type { Route } from '../config/navigation'

export const icons: Record<Route['path'], LucideIcon> = {
  '/dashboard': LayoutDashboard, '/explorer': FolderTree, '/graph': GitFork,
  '/impact': Radar, '/security': ShieldCheck, '/assistant': MessageSquareText,
  '/settings': Settings, '/help': CircleHelp,
}

export const modeLabel = appConfig.executionMode === 'browser' ? 'Browser Mode' : 'Local Mode'

export function Link({ href, onClick, ...props }: ComponentProps<'a'> & { href: string }) {
  return <a {...props} href={href} onClick={event => {
    onClick?.(event)
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || props.target || event.currentTarget.origin !== location.origin) return
    event.preventDefault()
    if (location.href !== event.currentTarget.href) {
      history.pushState(null, '', href)
      window.dispatchEvent(new Event('repomind:navigate'))
    }
  }} />
}

export function External({ children, ...props }: ComponentProps<'a'>) {
  return <a {...props} target="_blank" rel="noopener noreferrer">{children}</a>
}

export function Brand() {
  const name = appConfig.appName
  return <Link href="/" className="brand" aria-label={name + ' home'}>
    <Layers size={26} className="text-mint shrink-0" aria-hidden />
    <span>{name.endsWith(' AI') ? <>{name.slice(0, -2)}<span className="text-mint">AI</span></> : name}</span>
  </Link>
}
