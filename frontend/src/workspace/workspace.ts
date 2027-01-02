import type { Dependency } from '../types/dependencies'
import { zipLimits } from '../services/ingestion/ingestionLimits.ts'
import { zipProvider, ZipError } from '../services/ingestion/zipProvider.ts'
import { planRepository } from '../services/ingestion/plan.ts'
import { createAnalysisController } from '../services/analysis/analysisController.ts'
import { createRepositoryService, type MetadataState } from '../services/github/repositoryService.ts'
import { createTreeService, type TreeState } from '../services/github/repositoryTreeService.ts'
import { createSourceService, type SourceState } from '../services/github/sourceService.ts'
import type { TreeNode } from '../types/repositoryTree'
import { fileEligibility } from '../utils/fileEligibility.ts'
import { pageSize, visibleNodes } from '../utils/buildFileTree.ts'

export interface Position {
  anchor: number
  head: number
  top: number
  left: number
}

interface Workspace {
  mode: 'zip' | 'github'
  archive?: { name: string; size: number }
  inspecting?: boolean
  error?: string
  value: string
  metadata: MetadataState
  tree: TreeState
  source: SourceState
  tabs: TreeNode[]
  expanded: Set<string>
  query: string
  page: number
  notice: string
  reveal?: { path: string }
  jump?: { id: string; jobId: number }
}

function emptySnapshot(): Pick<Workspace, 'source' | 'tabs' | 'expanded' | 'query' | 'page' | 'notice' | 'reveal'> {
  return { source: { status: 'idle', files: 0, bytes: 0 }, tabs: [], expanded: new Set(), query: '', page: 0, notice: '', reveal: undefined }
}

export function tabLabel(node: TreeNode, tabs: TreeNode[]) {
  return tabs.some(other => other !== node && other.name === node.name) ? node.path : node.name
}

export function createWorkspace() {
  let state: Workspace = { mode: 'github', value: '', metadata: { status: 'idle' }, tree: { status: 'idle' }, ...emptySnapshot() }
  const analysis = createAnalysisController()
  const listeners = new Set<() => void>()
  const positions = new Map<TreeNode, Position>()
  let sources: ReturnType<typeof createSourceService> | undefined

  function update(changes: Partial<Workspace>) {
    state = { ...state, ...changes }
    for (const listener of listeners) listener()
  }

  function receive(source: SourceState) {
    const { tabs } = state
    if (source.status === 'success' && !tabs.includes(source.node)) {
      update({ source, tabs: [...tabs, source.node] })
    } else update({ source })
  }

  const trees = createTreeService(tree => {
    const current = state.tree.tree
    if (current && tree.tree && current !== tree.tree && !current.partial && !tree.tree.partial &&
        current.repositoryId === tree.tree.repositoryId && current.branch === tree.tree.branch &&
        current.treeSha === tree.tree.treeSha) {
      // Preserve the node references used by the cache and tabs on an unchanged refresh.
      update({ tree: { ...tree, tree: { ...tree.tree, nodes: current.nodes, rootNodes: current.rootNodes } } })
      return
    }
    if (tree.tree === current) {
      update({ tree })
      return
    }
    analysis.clear()
    sources?.dispose()
    positions.clear()
    sources = tree.tree && state.metadata.status === 'success'
      ? createSourceService(state.metadata.details, tree.tree, receive, limits => update({ tree: { ...state.tree, limits } }))
      : undefined
    update({ tree, jump: undefined, ...emptySnapshot() })
  })
  const metadata = createRepositoryService(next => {
    trees.reset()
    update({ metadata: next })
  })

  let selected: File | undefined
  let inspection: AbortController | undefined
  function cancelImport() {
    if (inspection) {
      selected = undefined
      update({ archive: undefined })
      inspection.abort()
    }
    inspection = undefined
    update({ inspecting: false })
  }
  function clear() {
    cancelImport()
    selected = undefined
    trees.reset(true)
    metadata.reset(true)
    update({ value: '', archive: undefined, error: undefined })
  }

  function choose(file: File) {
    clear()
    if (!/\.zip$/i.test(file.name) || !file.size || file.size > zipLimits.upload) {
      update({ error: 'Choose a nonempty .zip file up to 50 MiB.' })
      return
    }
    selected = file
    update({ archive: { name: file.name, size: file.size } })
  }

  async function loadZip() {
    if (!selected || inspection || state.mode !== 'zip' || state.tree.tree) return
    inspection = new AbortController()
    const { signal } = inspection
    update({ inspecting: true, error: undefined })
    try {
      const provider = await zipProvider(selected, signal)
      if (signal.aborted) return provider.dispose()
      sources = createSourceService(provider, provider.tree, receive, () => {})
      selected = undefined
      update({ tree: { status: 'success', tree: provider.tree } })
    } catch (error) {
      if (!signal.aborted) update({ error: error instanceof ZipError ? error.message : 'Cannot open this ZIP in the browser.' })
    } finally {
      if (!signal.aborted) {
        inspection = undefined
        update({ inspecting: false })
      }
    }
  }

  function select(node: TreeNode, cacheOnly = false) {
    if (!state.tree.tree?.nodes.includes(node)) return
    if (fileEligibility(node).eligible && state.tabs.length >= 10 && !state.tabs.includes(node)) {
      update({ notice: 'Ten files are open. Close a tab before opening another file.' })
      return
    }
    update({ notice: '', jump: state.source.status === 'expired' && state.source.node === node ? state.jump : undefined })
    return sources?.select(node, cacheOnly && !node.local)
  }

  function close(node?: TreeNode) {
    const index = node ? state.tabs.indexOf(node) : -1
    const tabs = node ? state.tabs.filter(item => item !== node) : []
    if (node) positions.delete(node)
    else positions.clear()
    update({ tabs, notice: '' })
    if (node && node !== state.source.node) return
    const next = tabs[Math.max(0, Math.min(index, tabs.length - 1))]
    if (next) void select(next, true)
    else sources?.close()
  }

  function closeOthers(node: TreeNode) {
    if (!state.tabs.includes(node)) return
    for (const item of positions.keys()) if (item !== node) positions.delete(item)
    update({ tabs: [node], notice: '' })
    if (state.source.node !== node) void select(node, true)
  }

  function reveal(path: string) {
    const tree = state.tree.tree
    if (!tree) return
    const expanded = new Set(state.expanded)
    const segments = path.split('/')
    for (let i = 1; i < segments.length; i++) expanded.add(segments.slice(0, i).join('/'))
    if (tree.nodes.some(node => node.path === path && node.type === 'directory')) expanded.add(path)
    const index = visibleNodes(tree.nodes, expanded, '').findIndex(node => node.path === path)
    if (index >= 0) update({ expanded, query: '', page: Math.floor(index / pageSize), reveal: { path } })
  }

  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    openDependency(item: Dependency, target = false) {
      const run = analysis.snapshot()
      const tree = state.tree.tree
      if (!tree || !run || !run.dependencies.items.includes(item) ||
          item.repositoryId !== tree.repositoryId || item.treeSha !== tree.treeSha) return false
      const node = tree.nodes.find(n => n.path === (target ? item.target : item.path))
      if (!node || (!target && node.sha !== item.blobSha)) return false
      void select(node, true)
      if (state.source.node !== node) return false
      if (!target) update({ jump: { jobId: run.jobId, id: item.id } })
      return true
    },
    analysis, choose, loadZip, cancelImport,
    switchMode(mode: Workspace['mode']) {
      if (state.mode === mode) return
      clear()
      update({ mode })
    },
    plan(scope: string, resume: boolean) {
      if (sources) return planRepository(sources.provider, sources.references(), scope, resume ? analysis.snapshot() : undefined)
    },
    analyzeRepository(scope = '', resume = false, requestLimit = Infinity) {
      if (sources && state.tree.tree) analysis.start(state.tree.tree, sources, sources.provider, scope, resume, requestLimit)
    },
    analyze() {
      if (sources && state.tree.tree) analysis.start(state.tree.tree, sources)
    },
    metadata, trees, clear, select, close, closeOthers, reveal,
    setValue: (value: string) => update({ value }),
    browse: (changes: Partial<Pick<Workspace, 'expanded' | 'page' | 'query'>>) => update(changes),
    cancel: () => sources?.cancel(),
    dismiss: () => { sources?.close(); update({ notice: '' }) },
    position: (node: TreeNode) => positions.get(node),
    remember(node: TreeNode, position: Position) {
      if (state.tabs.includes(node)) positions.set(node, position)
    },
    dispose() {
      clear()
      listeners.clear()
    },
  }
}
