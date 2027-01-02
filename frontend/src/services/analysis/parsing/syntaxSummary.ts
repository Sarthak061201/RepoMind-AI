import type { Node, Tree } from 'web-tree-sitter'
import { limits, type SyntaxDiagnostic, type SyntaxNodePreview } from '../../../types/parsing.ts'

export function range(node: Node) {
  const start = node.startPosition, end = node.endPosition
  return {
    from: node.startIndex, to: node.endIndex, startLine: start.row, startColumn: start.column,
    endLine: end.row, endColumn: end.column,
  }
}

export function inspectTree(tree: Tree, budget: number = limits.visited) {
  const root = tree.rootNode
  const preview: SyntaxNodePreview[] = []
  const diagnostics: SyntaxDiagnostic[] = []
  let visited = 0, named = 0, maxDepth = 0, errors = 0, missing = 0
  let incomplete = false, truncated = false
  const cursor = tree.walk()
  // Track visible ancestors independently of anonymous grammar tokens.
  const ancestors: number[] = []
  try {
    traversal: while (true) {
      if (visited >= budget) { incomplete = true; break }
      const node = cursor.currentNode
      const depth = cursor.currentDepth
      visited++
      maxDepth = Math.max(depth, maxDepth)
      if (node.isError || node.isMissing) {
        if (node.isMissing) missing++
        else errors++
        if (diagnostics.length < limits.diagnostics) {
          diagnostics.push({ ...range(node), kind: node.isMissing ? 'missing' : 'error' })
        }
      }
      if (node.isNamed) {
        named++
        if (depth < limits.depth && preview.length < limits.preview) {
          while (ancestors.length && ancestors.at(-1)! >= depth) ancestors.pop()
          preview.push({ ...range(node), type: node.type, depth: ancestors.length, hasError: node.hasError })
          ancestors.push(depth)
        } else truncated = true
      }
      if (cursor.gotoFirstChild()) continue
      while (!cursor.gotoNextSibling()) {
        if (!cursor.gotoParent()) break traversal
      }
    }
  } finally {
    cursor.delete()
  }
  return {
    status: root.hasError ? 'parsed-with-errors' as const : 'parsed' as const,
    root: root.type, visited, named, maxDepth, errors, missing, incomplete,
    truncated: truncated || incomplete, diagnostics, preview,
  }
}
