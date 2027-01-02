import type { Node, Tree } from 'web-tree-sitter'
import { importLimits as cap, type Extraction, type Occurrence } from '../../../types/dependencies.ts'
import { limits, type SupportedLanguage } from '../../../types/parsing.ts'
import { range } from '../parsing/syntaxSummary.ts'

const clean = (value: string) => !/[\p{Cc}\p{Bidi_Control}]/u.test(value)
const binding = (node: Node) => node.childForFieldName('name') ?? node

export function extractImports(tree: Tree, language: SupportedLanguage): Extraction {
  const start = performance.now()
  const items: Occurrence[] = []
  let partial = tree.rootNode.hasError
  const python = language === 'Python'

  function emit(node: Node, kind: Occurrence['kind'], specifier: string | null, names: string[], typeOnly = false) {
    if (items.length >= cap.file || (specifier !== null && (!clean(specifier) || specifier.length > cap.specifier))) {
      partial = true
      return
    }
    const kept = names.filter(n => n && n.length <= cap.name && clean(n)).slice(0, cap.names)
    if (kept.length !== names.length) partial = true
    items.push({ kind, specifier, names: kept, typeOnly, range: range(node) })
  }

  function pythonImport(node: Node) {
    const module = node.childForFieldName('module_name')
    const spec = node.type === 'future_import_statement' ? '__future__' : module?.text
    const names: string[] = []
    for (let i = 0; i < node.namedChildCount; i++) {
      const child = node.namedChild(i)!
      if (child.id === module?.id || child.type === 'comment') continue
      const name = binding(child).text
      const alias = child.childForFieldName('alias')?.text
      const label = alias ? name + ' as ' + alias : name
      if (!spec) emit(node, 'python', name, [label])
      else if (/^\.+$/.test(spec) && name !== '*') emit(node, 'from', spec, [label])
      else names.push(label)
      if (items.length >= cap.file || names.length > cap.names) {
        if (i + 1 < node.namedChildCount) partial = true
        break
      }
    }
    if (spec && names.length) emit(node, 'from', spec, names)
  }

  function literal(node: Node | null | undefined) {
    if (!node || (node.type !== 'string' && node.type !== 'template_string')) return null
    if (node.type === 'template_string' && node.namedChildren.some(n => n.type === 'template_substitution')) return null
    return node.text.slice(1, -1)
  }

  function javascript(node: Node) {
    if (node.type === 'call_expression') {
      const fn = node.childForFieldName('function')
      const kind = fn?.type === 'import' ? 'dynamic' : fn?.type === 'identifier' && fn.text === 'require' ? 'require' : null
      if (!kind) return
      const args = node.childForFieldName('arguments')
      if (args?.type !== 'arguments') return
      const arg = args.namedChildren.find(n => n.type !== 'comment')
      emit(node, kind, literal(arg), [])
      return
    }
    const clause = node.namedChildren.find(n => ['import_clause', 'import_require_clause', 'export_clause', 'namespace_export'].includes(n.type))
    const source = node.childForFieldName('source') ?? clause?.childForFieldName('source')
    if (!source) return
    const exporting = node.type === 'export_statement'
    const kind = exporting ? 're-export' : !clause ? 'side-effect' :
      clause.type === 'import_require_clause' ? 'require' : 'import'
    const names: string[] = []
    let allType = true
    function collect(container: Node) {
      for (let i = 0; i < container.namedChildCount; i++) {
        if (names.length >= cap.names) { partial = true; break }
        const part = container.namedChild(i)!
        if (part.type === 'comment' || part.id === source?.id) continue
        if (part.type === 'named_imports') { collect(part); continue }
        const type = part.child(0)?.type === 'type'
        allType &&= type
        const alias = part.childForFieldName('alias')
        const name = binding(part)
        if (part.type === 'namespace_import') names.push('* as ' + part.namedChild(part.namedChildCount - 1)?.text)
        else names.push((type ? 'type ' : '') + name.text + (alias ? ' as ' + alias.text : ''))
      }
    }
    if (clause?.type === 'namespace_export') { names.push('* as ' + clause.namedChild(0)?.text); allType = false }
    else if (clause) collect(clause)
    else if (exporting) { names.push('*'); allType = false }
    emit(node, kind, literal(source), names, node.children.some(n => n.type === 'type') || (!!names.length && allType))
  }

  const cursor = tree.walk()
  let visited = 0
  try {
    walk: while (true) {
      if (++visited > limits.visited) { partial = true; break }
      const node = cursor.currentNode
      if (python) {
        if (node.type === 'import_statement' || node.type === 'import_from_statement' ||
            node.type === 'future_import_statement') pythonImport(node)
      } else if (node.type === 'import_statement' || node.type === 'export_statement' || node.type === 'call_expression') {
        javascript(node)
      }
      if (cursor.gotoFirstChild()) continue
      while (!cursor.gotoNextSibling()) if (!cursor.gotoParent()) break walk
    }
  } finally { cursor.delete() }
  return { status: partial ? 'partial' : 'complete', items, durationMs: performance.now() - start }
}
