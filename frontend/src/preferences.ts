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

export const editorDefaults = { fontSize: 14, wordWrap: false, treeWidth: 280 }
export type EditorSettings = typeof editorDefaults
const editorKeys = { fontSize: 'repomind.editor.fontSize', wordWrap: 'repomind.editor.wordWrap', treeWidth: 'repomind.editor.treeWidth' }

function bounded(value: string | null, min: number, max: number, fallback: number) {
  return value && /^\d+$/.test(value) && +value >= min && +value <= max ? +value : fallback
}

export function readEditorSettings(): EditorSettings {
  try {
    return {
      fontSize: bounded(localStorage.getItem(editorKeys.fontSize), 11, 24, editorDefaults.fontSize),
      wordWrap: localStorage.getItem(editorKeys.wordWrap) === 'true',
      treeWidth: bounded(localStorage.getItem(editorKeys.treeWidth), 200, 480, editorDefaults.treeWidth),
    }
  } catch {
    return editorDefaults
  }
}

export function saveEditorSettings(settings: EditorSettings) {
  try {
    for (const key of Object.keys(editorKeys) as (keyof EditorSettings)[]) {
      localStorage.setItem(editorKeys[key], String(settings[key]))
    }
    return true
  } catch {
    return false
  }
}

export function resetPreferences() {
  try {
    for (const key of Object.values({ ...keys, ...editorKeys })) localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
