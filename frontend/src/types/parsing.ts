export type SupportedLanguage = 'Python' | 'JavaScript' | 'TypeScript' | 'TSX'

// Zero-based UTF-16 positions in the LF-normalized editor document. End is exclusive.
export interface SourceRange {
  from: number
  to: number
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
}

export interface SyntaxDiagnostic extends SourceRange {
  kind: 'error' | 'missing'
}

export interface SyntaxNodePreview extends SourceRange {
  type: string
  depth: number
  hasError: boolean
}

export interface SyntaxMetrics {
  status: 'parsed' | 'parsed-with-errors'
  language: SupportedLanguage
  root: string
  visited: number
  named: number
  maxDepth: number
  errors: number
  missing: number
  incomplete: boolean
  truncated: boolean
  diagnostics: SyntaxDiagnostic[]
  preview: SyntaxNodePreview[]
  parseMs: number
  initMs: number
}

export type FileParsingResult = SyntaxMetrics | { status: 'unsupported' } |
  { status: 'failed'; language: SupportedLanguage; reason: 'runtime' | 'grammar' | 'parse' }

export interface ParsingSummary {
  supportedTree: number
  supportedLoaded: number
  parsed: number
  recovered: number
  unsupported: number
  failed: number
  visited: number
  incomplete: boolean
  parseMs: number
  byLanguage: Partial<Record<SupportedLanguage, { parsed: number; loaded: number }>>
}

export const limits = { diagnostics: 20, preview: 150, depth: 8, visited: 100_000 } as const
