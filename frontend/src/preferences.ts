export type Theme = 'dark' | 'light' | 'system'
export type Sidebar = 'expanded' | 'collapsed'

export interface Preferences {
  theme: Theme
  sidebar: Sidebar
}

export const defaults: Preferences = { theme: 'dark', sidebar: 'expanded' }
const keys = { theme: 'repomind.theme', sidebar: 'repomind.sidebar' }

export function readPreferences(): Preferences {
  try {
    const theme = localStorage.getItem(keys.theme)
    const sidebar = localStorage.getItem(keys.sidebar)
    return {
      theme: theme === 'light' || theme === 'system' ? theme : defaults.theme,
      sidebar: sidebar === 'collapsed' ? sidebar : defaults.sidebar,
    }
  } catch {
    return defaults
  }
}

export function savePreferences(changes: Partial<Preferences>) {
  try {
    if (changes.theme) localStorage.setItem(keys.theme, changes.theme)
    if (changes.sidebar) localStorage.setItem(keys.sidebar, changes.sidebar)
    return true
  } catch {
    return false
  }
}

export function resetPreferences() {
  try {
    for (const key of Object.values(keys)) localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
