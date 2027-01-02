import type { Tree } from 'web-tree-sitter'
import { limits, type SupportedLanguage } from '../../../types/parsing.ts'
import { symbolLimits, type CodeSymbol, type FileSymbolResult, type SymbolFile, type SymbolIssue } from '../../../types/symbols.ts'
import { range } from '../parsing/syntaxSummary.ts'
import { definition, identifier, parameters } from './definitions.ts'
import { symbolId } from './symbolIndex.ts'

export function newBudget() {
  return { remaining: symbolLimits.job, bytes: symbolLimits.jobBytes }
}

export function extractSymbols(tree: Tree, language: SupportedLanguage, file: SymbolFile,
  budget = newBudget(), traversal: number = limits.visited): FileSymbolResult {
  const started = performance.now()
  const items: CodeSymbol[] = []
  const warnings = new Set<SymbolIssue>()
  const ids = new Set<string>()
  const scopes: { depth: number; item: CodeSymbol }[] = []
  const encoder = new TextEncoder()
  let bytes = 0
  let visited = 0
  const python = language === 'Python'
  const cursor = tree.walk()
  try {
    if (tree.rootNode.hasError) warnings.add('syntax')
    traversalLoop: while (true) {
      if (visited++ >= traversal) { warnings.add('traversal'); break }
      const depth = cursor.currentDepth
      while (scopes.length && scopes.at(-1)!.depth >= depth) scopes.pop()
      const scope = scopes.at(-1)
      const parent = scope?.item
      const node = cursor.currentNode
      const def = node.isNamed && definition(node, python, parent?.kind, scope?.depth === depth - 1)
      let descend = true
      if (def) {
        if (items.length >= symbolLimits.file) { warnings.add('file'); break }
        if (items.length >= budget.remaining) { warnings.add('job'); break }
        const name = identifier(def.name)
        const qualifiedName = parent ? parent.qualifiedName + '.' + name : name
        if (scopes.length >= symbolLimits.depth) {
          warnings.add('scope')
          descend = false
        } else if (!name || !def.name || !qualifiedName || qualifiedName.length > symbolLimits.qualified) {
          warnings.add(def.name && ['member_expression', 'computed_property_name', 'attribute',
            'subscript_expression', 'array_pattern', 'object_pattern'].includes(def.name.type) ? 'binding' : 'name')
          descend = false
        } else {
          const id = symbolId(file, def.kind, qualifiedName, def.declaration.startIndex)
          if (ids.has(id)) {
            warnings.add('duplicate')
            descend = false
          } else {
            const params = parameters(node, def.kind)
            const clipped = (params.parameterCount ?? 0) > symbolLimits.parameters
            if (clipped) warnings.add('parameters')
            if (def.limited) warnings.add('decorators')
            if (file.path.toLowerCase().endsWith('.pyi')) def.modifiers.push('declaration')
            const item: CodeSymbol = {
              repositoryId: file.repositoryId, treeSha: file.treeSha, path: file.path, blobSha: file.blobSha,
              id, name, qualifiedName, language, kind: def.kind, parentId: parent?.id ?? null, depth: scopes.length,
              declarationRange: range(def.declaration), nameRange: range(def.name), ...params,
              modifiers: def.modifiers, decorators: def.decorators, hasSyntaxErrors: node.hasError,
              incomplete: clipped || def.limited || node.hasError,
            }
            const cost = encoder.encode(JSON.stringify(item)).length + 1
            if (bytes + cost > Math.min(symbolLimits.fileBytes, budget.bytes)) { warnings.add('bytes'); break }
            bytes += cost
            ids.add(id)
            items.push(item)
            scopes.push({ depth, item })
          }
        }
      }
      if (descend && cursor.gotoFirstChild()) continue
      while (!cursor.gotoNextSibling()) if (!cursor.gotoParent()) break traversalLoop
    }
  } finally { cursor.delete() }
  budget.remaining -= items.length
  budget.bytes -= bytes
  return { status: warnings.size ? 'partial' : 'extracted', items, warnings: [...warnings],
    bytes, durationMs: performance.now() - started }
}
