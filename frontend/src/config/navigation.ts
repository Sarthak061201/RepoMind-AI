export const repository = 'https://github.com/Sarthak061201/RepoMind-AI'

export const resources = [
  ['Project repository', repository],
  ['Project README', repository + '/blob/main/README.md'],
  ['Architecture', repository + '/blob/main/docs/architecture.md'],
  ['Development roadmap', repository + '/blob/main/docs/roadmap.md'],
  ['Security policy', repository + '/blob/main/SECURITY.md'],
] as const

export const tools = [
  { path: '/explorer', title: 'File Explorer', description: 'Browse directories, source files and file metadata.' },
  { path: '/graph', title: 'Dependency Graph', description: 'Inspect file connections, import rankings and circular groups.' },
  { path: '/impact', title: 'Change Impact', description: 'Identify components that an edit could affect.' },
  { path: '/security', title: 'Security Review', description: 'Review authorized alerts and defensive remediation guidance.' },
] as const

export const assistant = {
  path: '/assistant',
  title: 'AI Assistant',
  description: 'Optional local AI assistance is planned for a future phase. No model is connected or required.',
} as const

export const groups = [
  { label: 'Workspace', items: [{ path: '/dashboard', title: 'Dashboard' }, ...tools] },
  { label: 'Intelligence', items: [assistant] },
  { label: 'System', items: [{ path: '/settings', title: 'Settings' }, { path: '/help', title: 'Help' }] },
] as const

export type Route = typeof groups[number]['items'][number]
export const routes: Route[] = groups.flatMap<Route>(group => group.items)

export function findRoute(path: string) {
  return routes.find(route => route.path === path.replace(/\/$/, ''))
}
