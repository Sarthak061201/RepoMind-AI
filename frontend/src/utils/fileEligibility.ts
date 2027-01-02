import { appConfig } from '../config/app.config.ts'
import type { RepositoryTree, TreeNode } from '../types/repositoryTree'
import type { FileCategory, FileEligibility } from '../types/source'
import { fileType } from './fileType.ts'

const { maxFileSizeKB, maxRepositorySizeMB } = appConfig.limits
export const aggregateBytes = maxRepositorySizeMB * 1024 ** 2
export const sourceLimit = Math.min(maxFileSizeKB * 1024, aggregateBytes, 2 * 1024 ** 2)

const words = (list: string) => new Set(list.split(/\s+/))
const sensitive = words('credentials.json credentials.yaml credentials.yml secrets.toml secrets.json secrets.yaml secrets.yml service-account.json id_rsa id_ed25519 id_dsa id_ecdsa .npmrc .pypirc .netrc .git-credentials .aws .ssh')
const dependencies = words('node_modules vendor .venv venv')
const outputs = words('__pycache__ .git dist build coverage .next .nuxt .cache target .gradle .idea .vscode out bin obj')
const locks = words('package-lock.json yarn.lock pnpm-lock.yaml poetry.lock cargo.lock composer.lock')
const binary = words(`png jpg jpeg gif webp ico bmp tif tiff avif mp3 wav mp4 avi mov flac ogg webm zip rar 7z tar gz bz2 xz
  exe dll so dylib class o obj pyc wasm jar pdf docx xlsx pptx db sqlite sqlite3 pkl pt pth onnx safetensors woff woff2 ttf otf`)
const docs = words('md mdx txt rst markdown text')
const configs = words('json jsonc yaml yml toml xml ini')
const configNames = words('dockerfile makefile gnumakefile .gitignore .gitattributes .editorconfig requirements.txt')
const sources = words(`py pyi pyw js jsx mjs cjs ts tsx mts cts java c h cpp hpp cc cxx hh cs go rs php rb kt kts swift
  html htm css scss sass vue svelte sql sh bash zsh ps1 lua dart r`)

function risky(part: string) {
  return sensitive.has(part) || /^\.env(?:\.|$)/.test(part) || /\.(pem|key|p12|pfx|jks|keystore)$/.test(part)
}

export function excludedFolder(part: string) {
  const name = part.toLowerCase()
  return risky(name) || dependencies.has(name) || outputs.has(name)
}

export function fileEligibility(node: TreeNode): FileEligibility {
  const { path, size, name } = node
  const { inferredType, extension } = fileType(name)
  const suffix = extension ?? ''
  const parts = path.toLowerCase().split('/')
  const base = parts.pop()!
  function result(category: FileCategory, displayMessage: string, reason: string = category): FileEligibility {
    return {
      eligible: category === 'source' || category === 'documentation' || category === 'configuration',
      category, displayMessage, reason, inferredLanguage: inferredType === 'Unknown' ? (category === 'documentation' ? 'Text' : null) : inferredType, size, path,
    }
  }
  if (node.type === 'symlink') return result('symlink', 'Symbolic links are not followed.')
  if (node.type === 'submodule') return result('submodule', 'External Git submodules are not automatically retrieved.')
  if (node.type !== 'file' || (node.local ? node.sha !== null || node.mode !== null :
      !['100644', '100755'].includes(node.mode ?? '') ||
      typeof node.sha !== 'string' || !/^[a-f0-9]{40}$/i.test(node.sha)) || path.length > 4096 || parts.length >= 64 ||
      !name || name !== path.split('/').at(-1) || name === '.' || name === '..' ||
      parts.some(part => !part || part === '.' || part === '..') || /^[a-z]:|[\\\p{Cc}\p{Bidi_Control}]/iu.test(path)) {
    return result('invalid', 'This entry has invalid file metadata.')
  }
  if (risky(base) || parts.some(risky)) {
    return result('sensitive', 'This file is excluded because it may contain credentials or confidential configuration.')
  }
  if (locks.has(base) || parts.some(part => dependencies.has(part))) {
    return result('dependency', 'Dependency folders and lockfiles are excluded by default.')
  }
  if (parts.some(part => outputs.has(part)) || /\.(min\.(js|css)|bundle\.js|map)$|\.generated\./.test(base)) {
    return result('generated', 'This path matches a generated, minified or tooling file pattern.')
  }
  if (binary.has(suffix)) return result('binary', 'Binary files are unavailable in source preview.')
  if (size === null) return result('invalid', 'The file size is unknown. Preview requires a known size.', 'unknown-size')
  if (!Number.isSafeInteger(size) || size < 0) return result('invalid', 'The reported file size is invalid.')
  if (size > sourceLimit) return result('oversized', 'This file exceeds the source preview limit of ' + sourceLimit / 1024 + ' KB.')
  if (configNames.has(base) || configs.has(suffix)) return result('configuration', 'Configuration file')
  if (base === 'readme' || base === 'license' || docs.has(suffix)) return result('documentation', 'Documentation file')
  if (sources.has(suffix)) return result('source', 'Source file')
  return result('unsupported', 'Source preview is unavailable for this file type.')
}

// Nodes are immutable for the lifetime of a workspace snapshot.
const summaries = new WeakMap<TreeNode[], ReturnType<typeof countEligibility>>()

export function summarizeEligibility(tree: RepositoryTree) {
  const counts = summaries.get(tree.nodes) ?? Object.freeze(countEligibility(tree))
  summaries.set(tree.nodes, counts)
  return counts
}

function countEligibility(tree: RepositoryTree) {
  const seen = new Set<string>()
  const counts = { eligible: 0, dependency: 0, generated: 0, binary: 0, sensitive: 0, oversized: 0, unsupported: 0, invalid: 0 }
  for (const node of tree.nodes) {
    if (node.type !== 'file' || seen.has(node.path)) continue
    seen.add(node.path)
    const { eligible, category } = fileEligibility(node)
    if (eligible) counts.eligible++
    else if (category !== 'source' && category !== 'documentation' && category !== 'configuration' &&
      category !== 'symlink' && category !== 'submodule') counts[category]++
  }
  return counts
}
