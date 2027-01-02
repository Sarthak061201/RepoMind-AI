import { useLayoutEffect, useRef, useState } from 'react'
import { Compartment, EditorState } from '@codemirror/state'
import { Decoration, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { bracketMatching, foldGutter, syntaxHighlighting } from '@codemirror/language'
import { closeSearchPanel, openSearchPanel, search } from '@codemirror/search'
import { classHighlighter } from '@lezer/highlight'
import { Copy, MoreHorizontal, CopyCheck, Maximize2, Minimize2, Minus, Plus, Search, WrapText, X, ListOrdered, LockKeyhole } from 'lucide-react'
import type { PreferenceControls } from '../../hooks/usePreferences'
import type { SourceState } from '../../services/github/sourceService'
import { useRepositoryWorkspace } from '../../workspace/RepositoryWorkspaceProvider'
import { editorLanguage, loadLanguage } from './languages'
import { SyntaxStructure } from '../analysis/SyntaxStructure'
import type { CodeSymbol } from '../../types/symbols'
import { sameFile } from '../../services/analysis/symbols/symbolIndex'
import type { Dependency } from '../../types/dependencies'
import type { SourceRange } from '../../types/parsing'
import { findPanel } from './findPanel'

interface Props {
  occurrence?: Dependency
  target?: CodeSymbol
  request?: { jobId: number; id: string }
  source: Extract<SourceState, { status: 'success' }>
  preferences: PreferenceControls
  expanded: boolean
  expand: () => void
}

const wrap = new Compartment()
const highlight = new Compartment()
const grammar = new Compartment()

export default function CodeViewer({ occurrence, target, request, source, preferences, expanded, expand }: Props) {
  const { actions } = useRepositoryWorkspace()
  const { file, node, cached } = source
  const { fontSize, wordWrap } = preferences.editor
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [highlighted, setHighlighted] = useState(false)
  const [jump, setJump] = useState(false)
  const [message, setMessage] = useState('')

  useLayoutEffect(() => {
    const saved = actions.position(node)
    const language = editorLanguage(file.name, file.content)
    function track(state: EditorState) {
      const pos = state.selection.main.head
      const line = state.doc.lineAt(pos)
      setCursor({ line: line.number, column: pos - line.from + 1 })
    }
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: file.content,
        selection: saved && { anchor: saved.anchor, head: saved.head },
        extensions: [
          EditorState.readOnly.of(true), EditorView.editable.of(false),
          EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': 'Read-only source', 'aria-readonly': 'true' }),
          lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), foldGutter(), bracketMatching(),
          syntaxHighlighting(classHighlighter), grammar.of([]), wrap.of([]), highlight.of([]),
          search({ top: true, literal: true, createPanel: findPanel }),
          keymap.of([{ key: 'Mod-f', run: openSearchPanel }, { key: 'Escape', run: closeSearchPanel }]),
          EditorView.updateListener.of(update => { if (update.selectionSet) track(update.state) }),
        ],
      }),
    })
    editor.current = view
    track(view.state)
    if (saved) {
      view.scrollDOM.scrollTop = saved.top
      view.scrollDOM.scrollLeft = saved.left
    }
    if (language) void loadLanguage(language).then(extension => {
      if (editor.current !== view) return
      view.dispatch({ effects: grammar.reconfigure(extension) })
      setHighlighted(true)
    }).catch(() => { if (editor.current === view) setHighlighted(false) })
    return () => {
      const { anchor, head } = view.state.selection.main
      actions.remember(node, { anchor, head, top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft })
      clearTimeout(timer.current)
      editor.current = null
      view.destroy()
    }
  }, [actions, node, file])

  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: wrap.reconfigure(wordWrap ? EditorView.lineWrapping : []) })
    editor.current?.requestMeasure()
  }, [wordWrap, fontSize])

  async function copy(selected: boolean) {
    const view = editor.current
    if (!view) return
    const { from, to } = view.state.selection.main
    if (selected && from === to) return setMessage('Select some text first.')
    try {
      await navigator.clipboard.writeText(selected ? view.state.sliceDoc(from, to) : file.content)
      setMessage(selected ? 'Selection copied' : 'File copied')
    } catch { setMessage('Clipboard unavailable') }
  }

  function reveal(range: SourceRange) {
    const view = editor.current
    if (!view) return
    const { doc } = view.state
    const { from, to, startLine, startColumn, endLine, endColumn } = range
    if (to > doc.length || doc.lineAt(from).number !== startLine + 1 ||
        doc.lineAt(to).number !== endLine + 1 || doc.lineAt(from).from + startColumn !== from ||
        doc.lineAt(to).from + endColumn !== to) return
    const mark = from === to ? Decoration.line({ class: 'syntax-hit' }).range(doc.lineAt(from).from)
      : Decoration.mark({ class: 'syntax-hit' }).range(from, to)
    view.dispatch({
      selection: { anchor: from },
      effects: [highlight.reconfigure(EditorView.decorations.of(Decoration.set(mark))),
        EditorView.scrollIntoView(from, { y: 'center' })],
    })
    view.focus()
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (editor.current === view) view.dispatch({ effects: highlight.reconfigure([]) })
    }, 2400)
  }

  useLayoutEffect(() => {
    const doc = editor.current?.state.doc
    if (occurrence && !target && sameFile(occurrence, file)) return reveal(occurrence.range)
    if (!target || !doc || !sameFile(target, file)) return
    const { from, to } = target.nameRange
    if (from >= 0 && to <= doc.length && doc.sliceString(from, to) === target.name) reveal(target.nameRange)
  }, [occurrence, target, request, file])

  function go(value: string) {
    const view = editor.current
    if (!view) return
    if (!/^[1-9]\d*$/.test(value) || +value > file.lineCount) {
      setMessage('Enter a line from 1 to ' + file.lineCount + '.')
      return
    }
    const pos = view.state.doc.line(+value).from
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) })
    view.focus()
    setMessage('')
    setJump(false)
  }

  const selectionCopy = <button className="selection-copy" title="Copy selection" onMouseDown={e => e.preventDefault()} onClick={() => void copy(true)}><CopyCheck /></button>
  const fontTools = <div className="font-tools">
        <button title="Decrease font size" disabled={fontSize <= 11} onClick={() => preferences.updateEditor({ fontSize: fontSize - 1 })}><Minus /></button>
        <button title="Reset font size" onClick={() => preferences.updateEditor({ fontSize: 14 })}>{fontSize}px</button>
        <button title="Increase font size" disabled={fontSize >= 24} onClick={() => preferences.updateEditor({ fontSize: fontSize + 1 })}><Plus /></button>
      </div>

  return <>
    <div className="code-tools">
      <button title="Find in file" onClick={() => { if (editor.current) openSearchPanel(editor.current) }}><Search /></button>
      <button title="Go to line" disabled={!file.lineCount} onClick={() => { setMessage(''); setJump(!jump) }}><ListOrdered /></button>
      <button title="Wrap lines" aria-pressed={wordWrap} onClick={() => preferences.updateEditor({ wordWrap: !wordWrap })}><WrapText /></button>
      {selectionCopy}
      <button title="Copy source" onClick={() => void copy(false)}><Copy /></button>
      {fontTools}
      <details className="extra-tools">
        <summary aria-label="More editor controls"><MoreHorizontal /></summary>
        <div>{selectionCopy}{fontTools}</div>
      </details>
      <button className="ml-auto" title={expanded ? 'Restore viewer' : 'Expand viewer'} onClick={expand}>{expanded ? <Minimize2 /> : <Maximize2 />}</button>
      <button title="Close file" onClick={() => actions.close(node)}><X /></button>
    </div>
    {jump && <form className="find-panel" onSubmit={event => {
      event.preventDefault()
      go(String(new FormData(event.currentTarget).get('line')))
    }}>
      <input autoFocus name="line" placeholder="Line number" inputMode="numeric" autoComplete="off" aria-label="Line number"
        onKeyDown={event => { if (event.key === 'Escape') setJump(false) }} />
      <button>Go</button>
    </form>}
    {message && <button className="editor-notice" onClick={() => setMessage('')} role="status">{message}</button>}
    <div className="code-host" ref={host} style={{ fontSize }} />
    <SyntaxStructure file={file} reveal={reveal} />
    <footer className="code-status">
      <span><LockKeyhole size={12} />Read-only</span>
      <span>{file.inferredLanguage ?? 'Text'}{!highlighted && ' · Plain text'}</span>
      <span>{file.encoding}</span>
      <span>{file.sizeBytes.toLocaleString()} B</span>
      <span>{file.lineCount.toLocaleString()} lines</span>
      {cached && <span>Cached</span>}
      <span className="ml-auto">Ln {cursor.line}, Col {cursor.column}</span>
    </footer>
  </>
}
