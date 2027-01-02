import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createWorkspace } from './workspace'

const Context = createContext<ReturnType<typeof createWorkspace> | null>(null)

export function RepositoryWorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspace] = useState(createWorkspace)
  useEffect(() => workspace.dispose, [workspace])
  return <Context.Provider value={workspace}>{children}</Context.Provider>
}

export function useRepositoryWorkspace() {
  const actions = useContext(Context)
  if (!actions) throw new Error('Missing repository workspace')
  const state = useSyncExternalStore(actions.subscribe, actions.snapshot)
  return { ...state, actions }
}
