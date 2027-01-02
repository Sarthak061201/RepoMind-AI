import { useLayoutEffect, useState } from 'react'
import { editorDefaults, readEditorSettings, saveEditorSettings, type EditorSettings, defaults, readPreferences, resetPreferences, savePreferences, type Preferences } from '../preferences'

export function usePreferences() {
  const [values, setValues] = useState(readPreferences)
  const [editor, setEditor] = useState(readEditorSettings)
  const [stored, setStored] = useState(true)
  const [light, setLight] = useState(false)

  useLayoutEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)')
    function apply() {
      const isLight = values.theme === 'system' ? media.matches : values.theme === 'light'
      setLight(isLight)
      document.documentElement.dataset.theme = isLight ? 'light' : 'dark'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isLight ? '#f5f7fa' : '#090d14')
    }
    apply()
    if (values.theme === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
  }, [values.theme])

  function update(changes: Partial<Preferences>) {
    setValues(previous => ({ ...previous, ...changes }))
    setStored(savePreferences(changes))
  }

  function updateEditor(changes: Partial<EditorSettings>) {
    const next = { ...editor, ...changes }
    setEditor(next)
    setStored(saveEditorSettings(next))
  }

  function reset() {
    setEditor(editorDefaults)
    setValues(defaults)
    setStored(resetPreferences())
  }

  return { ...values, editor, updateEditor, light, update, reset, stored }
}

export type PreferenceControls = ReturnType<typeof usePreferences>
