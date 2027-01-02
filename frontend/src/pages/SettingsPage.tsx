import { useState } from 'react'
import { Monitor, Moon, PanelLeftClose, PanelLeftOpen, RotateCcw, Sun } from 'lucide-react'
import { modeLabel } from '../components/Navigation'
import { appConfig } from '../config/app.config'
import type { PreferenceControls } from '../hooks/usePreferences'

const themes = [['dark', Moon], ['light', Sun], ['system', Monitor]] as const
const sides = [['expanded', PanelLeftOpen], ['collapsed', PanelLeftClose]] as const
const { limits } = appConfig

export default function SettingsPage({ preferences }: { preferences: PreferenceControls }) {
  const [reset, setReset] = useState(false)
  return <>
    <h1>Settings</h1>
    <p className="intro">Customize this workspace on your device.</p>
    <div className="panel settings" onChange={() => setReset(false)}>
      <fieldset>
        <legend>Appearance</legend>
        {themes.map(([theme, Icon]) => <label key={theme}>
          <input type="radio" name="theme" value={theme} checked={preferences.theme === theme}
            onChange={() => preferences.update({ theme })} />
          <Icon size={17} />{theme}
        </label>)}
      </fieldset>
      <fieldset>
        <legend>Navigation</legend>
        {sides.map(([sidebar, Icon]) => <label key={sidebar}>
          <input type="radio" name="sidebar" value={sidebar} checked={preferences.sidebar === sidebar}
            onChange={() => preferences.update({ sidebar })} />
          <Icon size={17} />{sidebar}
        </label>)}
        <p>Sidebar width applies on desktop. Smaller screens use the menu.</p>
      </fieldset>
      <section>
        <h2>Application information</h2>
        <p>These limits apply to planned repository processing.</p>
        <dl>
          <dt>Application</dt><dd>{appConfig.appName}</dd>
          <dt>Execution mode</dt><dd>{modeLabel}</dd>
          <dt>Repository file limit</dt><dd>{limits.maxRepositoryFiles.toLocaleString()}</dd>
          <dt>Maximum file size</dt><dd>{limits.maxFileSizeKB} KiB</dd>
          <dt>Maximum repository size</dt><dd>{limits.maxRepositorySizeMB} MiB</dd>
        </dl>
      </section>
      <section>
        <h2>Privacy</h2>
        <p>Reset restores the dark theme, expanded sidebar, 14 px editor text, wrapping off and a 280 px file tree. Repository data stays in memory.</p>
        <button className="button mt-4" onClick={() => { preferences.reset(); setReset(true) }}>
          <RotateCcw size={15} />Reset Preferences
        </button>
        <span role="status" className="text-mint ml-3">
          {reset && preferences.stored && preferences.theme === 'dark' &&
            preferences.sidebar === 'expanded' && 'Preferences reset.'}
        </span>
      </section>
    </div>
  </>
}
