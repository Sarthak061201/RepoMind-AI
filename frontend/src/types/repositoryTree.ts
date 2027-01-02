import type { RepositoryFile } from './repository'

export interface TreeNode extends Omit<RepositoryFile, 'type'> {
  type: RepositoryFile['type'] | 'symlink' | 'submodule'
  sha: string | null
  mode: string | null
  depth: number
  children: TreeNode[]
  inferredType: string | null
}

export interface RepositoryTree {
  repositoryId: number
  owner: string
  repositoryName: string
  branch: string
  treeSha: string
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
