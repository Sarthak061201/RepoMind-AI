import type { RepositoryFile } from './repository'

export interface TreeNode extends Omit<RepositoryFile, 'type'> {
  type: RepositoryFile['type'] | 'symlink' | 'submodule'
  sha: string | null
  local?: true
  mode: string | null
  depth: number
  children: TreeNode[]
  inferredType: string | null
}

export interface RepositoryTree {
  repositoryId: number | string
  owner: string | null
  repositoryName: string
  branch: string | null
  treeSha: string | null
  commitSha: null
  fetchedAt: string
  rootNodes: TreeNode[]
  nodes: TreeNode[]
  totalFiles: number
  totalDirectories: number
  symlinks: number
  submodules: number
  totalKnownBytes: number
  unknownSizeFiles: number
  maxDirectoryDepth: number
  extensions: [string, number][]
  skippedEntries: number
  truncated: boolean
  localLimit: boolean
  partial: boolean
  warnings: string[]
}
