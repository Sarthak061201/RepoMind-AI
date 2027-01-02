import type { Language, Parser, Tree } from 'web-tree-sitter'
import type { FileParsingResult, SupportedLanguage } from '../../../types/parsing'
import { inspectTree } from './syntaxSummary.ts'

const assets = {
  Python: new URL('../../../assets/tree-sitter/tree-sitter-python.wasm', import.meta.url),
  JavaScript: new URL('../../../assets/tree-sitter/tree-sitter-javascript.wasm', import.meta.url),
  TypeScript: new URL('../../../assets/tree-sitter/tree-sitter-typescript.wasm', import.meta.url),
  TSX: new URL('../../../assets/tree-sitter/tree-sitter-tsx.wasm', import.meta.url),
} satisfies Record<SupportedLanguage, URL>

async function initialize() {
  const api = await import('web-tree-sitter')
  await api.Parser.init()
  return api
}

export function createParserManager(init = initialize) {
  let runtime: ReturnType<typeof initialize> | undefined
  const languages = new Map<SupportedLanguage, Promise<Language>>()
  let parser: Parser | undefined

  async function parse(language: SupportedLanguage, source: string, onTree?: (tree: Tree) => void): Promise<FileParsingResult> {
    const start = performance.now()
    let reason: 'runtime' | 'grammar' | 'parse' = 'runtime'
    try {
      const api = await (runtime ??= init())
      reason = 'grammar'
      let loading = languages.get(language)
      if (!loading) {
        loading = api.Language.load(assets[language])
        languages.set(language, loading)
      }
      const grammar = await loading
      parser ??= new api.Parser()
      parser.setLanguage(grammar)
      reason = 'parse'
      const normalized = source.replace(/\r\n?/g, '\n')
      const ready = performance.now()
      const tree = parser.parse(normalized)
      if (!tree) throw new Error()
      try {
        const parseMs = performance.now() - ready
        const summary = inspectTree(tree)
        onTree?.(tree)
        return { ...summary, language, parseMs, initMs: ready - start }
      } finally {
        tree.delete()
      }
    } catch {
      // A fresh job creates a new worker and retries failed loads.
      if (reason === 'parse') {
        parser?.delete()
        parser = undefined
      }
      return { status: 'failed', language, reason }
    }
  }

  function dispose() {
    parser?.delete()
    parser = undefined
    languages.clear()
    runtime = undefined
  }
  return { parse, dispose }
}
