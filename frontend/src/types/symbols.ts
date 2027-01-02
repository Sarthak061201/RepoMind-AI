import type { SourceRange, SupportedLanguage } from './parsing'

export const kinds = ['function', 'method', 'class', 'constructor', 'interface', 'type', 'enum',
  'namespace', 'signature', 'getter', 'setter', 'object'] as const
export const modifiers = ['async', 'static', 'classmethod', 'abstract', 'export', 'default', 'generator',
  'generic', 'declaration', 'jsx-return'] as const
export const issues = {
  syntax: 'Syntax errors may hide definitions.',
  traversal: 'Symbol traversal budget reached.',
  scope: 'Nesting limit reached.',
  binding: 'Skipped a computed name or assignment without a simple identifier.',
  name: 'Skipped a missing, unsafe or oversized name.',
  parameters: 'Parameter details were limited.',
  file: 'File symbol limit reached.',
  job: 'Workspace symbol limit reached.',
  bytes: 'Symbol data budget reached.',
  duplicate: 'Duplicate definition skipped.',
  decorators: 'Decorator details were limited.',
} as const

export const symbolLimits = {
  file: 500, job: 5000, depth: 32, parameters: 50, name: 256, qualified: 1024,
  fileBytes: 768 * 1024, jobBytes: 6 * 1024 ** 2,
}
export type SymbolKind = typeof kinds[number]
export type SymbolModifier = typeof modifiers[number]
export type SymbolIssue = keyof typeof issues

export interface SymbolParameter {
  name: string | null
  rest: boolean
  optional: boolean
  hasDefault: boolean
  complex: boolean
}

export interface SymbolFile {
  repositoryId: number | string
  treeSha: string | null
  blobSha: string | null
  path: string
}

export interface CodeSymbol extends SymbolFile {
  language: SupportedLanguage
  id: string
  name: string
  qualifiedName: string
  kind: SymbolKind
  parentId: string | null
  depth: number
  declarationRange: SourceRange
  nameRange: SourceRange
  modifiers: SymbolModifier[]
  decorators: string[]
  parameterCount: number | null
  parameters: SymbolParameter[]
  hasSyntaxErrors: boolean
  incomplete: boolean
}

export type FileSymbolResult =
  | { status: 'skipped' | 'unsupported' | 'failed' }
  | { status: 'extracted' | 'partial'; items: CodeSymbol[]; warnings: SymbolIssue[]; durationMs: number; bytes: number }

export interface WorkspaceSymbolIndex {
  items: CodeSymbol[]
  counts: Partial<Record<SymbolKind, number>>
  files: number
  partial: number
  failed: number
  durationMs: number
}
