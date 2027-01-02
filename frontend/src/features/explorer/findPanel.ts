import type { EditorView } from '@codemirror/view'
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, SearchQuery, setSearchQuery } from '@codemirror/search'

// A literal-only CodeMirror panel. No replacement or regular expression controls.
export function findPanel(view: EditorView) {
  const dom = document.createElement('div')
  dom.className = 'find-panel'
  const input = document.createElement('input')
  input.setAttribute('main-field', 'true')
  input.setAttribute('aria-label', 'Find in file')
  input.placeholder = 'Find in file'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.maxLength = 256
  const initial = getSearchQuery(view.state)
  input.value = initial.search
  let sensitive = initial.caseSensitive
  const feedback = document.createElement('span')
  feedback.setAttribute('role', 'status')
  function button(label: string, text: string, click: () => void) {
    const control = document.createElement('button')
    control.title = label
    control.setAttribute('aria-label', label)
    control.textContent = text
    control.onclick = click
    return control
  }
  const toggle = button('Match case', 'Aa', () => {
    sensitive = !sensitive
    update()
  })
  function update() {
    const query = new SearchQuery({ search: input.value, literal: true, caseSensitive: sensitive })
    view.dispatch({ effects: setSearchQuery.of(query) })
    toggle.setAttribute('aria-pressed', String(sensitive))
    feedback.textContent = query.valid && query.getCursor(view.state).next().done ? 'No matches' : ''
  }
  function move(back: boolean) {
    if (input.value) (back ? findPrevious : findNext)(view)
  }
  input.oninput = update
  dom.onkeydown = event => {
    if (event.key === 'Escape') closeSearchPanel(view)
    else if (event.key === 'Enter' && event.target === input) move(event.shiftKey)
    else return
    event.preventDefault()
  }
  dom.append(input, toggle, button('Previous match', '↑', () => move(true)),
    button('Next match', '↓', () => move(false)), button('Close search', '×', () => closeSearchPanel(view)), feedback)
  toggle.setAttribute('aria-pressed', String(sensitive))
  return { dom, top: true, mount() { input.focus(); input.select() } }
}
