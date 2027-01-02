export type FileCategory = 'source' | 'documentation' | 'configuration' | 'dependency' |
  'generated' | 'binary' | 'sensitive' | 'oversized' | 'unsupported' | 'symlink' | 'submodule' | 'invalid'

export interface FileEligibility {
  eligible: boolean
  category: FileCategory
  reason: string
  displayMessage: string
  inferredLanguage: string | null
  size: number | null
  path: string
}

export interface SourceFile {
  repositoryId: number
  repositoryOwner: string
  repositoryName: string
  treeSha: string
  blobSha: string
  path: string
  name: string
  extension: string | null
  inferredLanguage: string | null
  content: string
  sizeBytes: number
  lineCount: number
  encoding: 'UTF-8'
  fetchedAt: string
}
