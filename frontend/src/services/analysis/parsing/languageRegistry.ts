import type { FileStatistics, SourceRun } from '../../../types/analysis'
import type { ParsingSummary, SupportedLanguage } from '../../../types/parsing'
import type { RepositoryTree } from '../../../types/repositoryTree'
import type { SourceFile } from '../../../types/source'
import { fileEligibility } from '../../../utils/fileEligibility.ts'
import { fileType } from '../../../utils/fileType.ts'

export const grammars = {
  Python: { extensions: ['py', 'pyi'], version: '0.25.0' },
  JavaScript: { extensions: ['js', 'jsx', 'mjs', 'cjs'], version: '0.25.0' },
  TypeScript: { extensions: ['ts', 'mts', 'cts'], version: '0.23.2' },
  TSX: { extensions: ['tsx'], version: '0.23.2' },
} satisfies Record<SupportedLanguage, { extensions: string[]; version: string }>

const registry = new Map<string, SupportedLanguage>()
for (const name of Object.keys(grammars) as SupportedLanguage[]) {
  for (const ext of grammars[name].extensions) registry.set(ext, name)
}

export function languageFor(path: string) {
  return registry.get(fileType(path.split('/').at(-1)!).extension ?? '')
}

export function supportedCount(tree: RepositoryTree) {
  const paths = new Set<string>()
  for (const node of tree.nodes) {
    if (node.type === 'file' && languageFor(node.path) && fileEligibility(node).eligible) paths.add(node.path)
  }
  return paths.size
}

export function parsingSummary(supportedTree: number, loaded: string[], files: FileStatistics[]) {
  const summary: ParsingSummary = {
    supportedTree, supportedLoaded: 0, parsed: 0, recovered: 0, unsupported: 0,
    failed: 0, visited: 0, incomplete: false, parseMs: 0, byLanguage: {},
  }
  for (const path of loaded) {
    const language = languageFor(path)
    if (!language) continue
    summary.supportedLoaded++
    const group = summary.byLanguage[language] ??= { parsed: 0, loaded: 0 }
    group.loaded++
  }
  for (const { parsing } of files) {
    if (parsing.status === 'unsupported') summary.unsupported++
    else if (parsing.status === 'failed') summary.failed++
    else {
      summary.parsed++
      summary.byLanguage[parsing.language]!.parsed++
      if (parsing.status === 'parsed-with-errors') summary.recovered++
      summary.visited += parsing.visited
      summary.incomplete ||= parsing.incomplete
      summary.parseMs += parsing.parseMs
    }
  }
  return summary
}

export function matchingSyntax(run: SourceRun | undefined, file: SourceFile) {
  if (run?.repositoryId !== file.repositoryId || run.treeSha !== file.treeSha) return
  return run.files.find(item => item.path === file.path && item.blobSha === file.blobSha)?.parsing
}
