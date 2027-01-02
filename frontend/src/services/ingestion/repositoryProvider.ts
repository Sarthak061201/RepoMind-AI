import type { RepositoryTree, TreeNode } from '../../types/repositoryTree'
import type { GitHubRepositoryDetails } from '../../types/repository'
import { fileEligibility } from '../../utils/fileEligibility.ts'
import { analysisCapacity, getBlob, GitHubError, validSelection, type Limits } from '../github/githubClient.ts'

export interface RepositoryProvider {
  kind: 'github' | 'zip'
  tree: RepositoryTree
  accepts(node: TreeNode): boolean
  read(node: TreeNode, signal: AbortSignal, analysis?: boolean): Promise<{
    data: { text: string; bytes: number }; limits: Limits | null
  }>
  dispose(): void
}

export function githubProvider(repo: GitHubRepositoryDetails, tree: RepositoryTree): RepositoryProvider {
  return {
    kind: 'github', tree,
    accepts: node => !node.local && validSelection(repo, tree, node),
    async read(node, signal, analysis) {
      signal.throwIfAborted()
      if (!this.accepts(node) || !fileEligibility(node).eligible) throw new GitHubError('invalid')
      if (analysis && !analysisCapacity()) throw new GitHubError('limited')
      return getBlob(repo, tree, node, signal)
    },
    // Each caller owns its AbortController, including previews running alongside analysis.
    dispose() {},
  }
}
