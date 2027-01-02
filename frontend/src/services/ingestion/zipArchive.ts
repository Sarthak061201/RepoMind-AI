import type { FileEntry } from '@zip.js/zip.js/lib/zip-core-custom.js'
import { zipLimits } from './ingestionLimits.ts'
import { assembleTree, type LocalEntry } from '../../utils/buildFileTree.ts'
import { excludedFolder, fileEligibility, sourceLimit } from '../../utils/fileEligibility.ts'
import { validateText } from '../github/githubClient.ts'

export class ArchiveError extends Error {}

export async function extract(entry: FileEntry, signal: AbortSignal, remaining: number) {
  const limit = Math.min(sourceLimit, remaining, entry.uncompressedSize, entry.compressedSize * zipLimits.ratio)
  if (entry.uncompressedSize > limit) throw new ArchiveError('ZIP source size limit reached.')
  let bytes = 0, text = ''
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  await entry.getData(new WritableStream<Uint8Array>({
    write(chunk) {
      signal.throwIfAborted()
      if (chunk.length > limit - bytes) throw new ArchiveError('ZIP expansion limit reached.')
      bytes += chunk.length
      text += decoder.decode(chunk, { stream: true })
    },
  }), { signal, checkCrc32: true, checkOverlappingEntry: true, useWebWorkers: false })
  signal.throwIfAborted()
  if (bytes !== entry.uncompressedSize) throw new ArchiveError('Unexpected ZIP entry size.')
  return validateText(text + decoder.decode(), bytes)
}

export async function inspectArchive(file: File, signal: AbortSignal, limits = zipLimits) {
  if (!/\.zip$/i.test(file.name) || !file.size || file.size > limits.upload)
    throw new ArchiveError('Select a nonempty .zip file up to 50 MiB.')
  const { BlobReader, ZipReader } = await import('./zipReader.ts')
  const reader = new ZipReader(new BlobReader(file), { strictness: 'strict', useWebWorkers: false, signal })
  const entries: LocalEntry[] = []
  const sources = new Map<string, FileEntry>()
  const seen = new Set<string>()
  let expanded = 0, compressed = 0, count = 0, files = 0, chars = 0
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      signal.throwIfAborted()
      if (++count > limits.entries) throw new ArchiveError('Too many ZIP entries.')
      const { directory, encrypted, compressionMethod, compressedSize, uncompressedSize: size } = entry
      // Upper Unix type nibble and lower DOS volume/reparse flags.
      const kind = entry.externalFileAttributes >>> 28
      if (encrypted || entry.symlink || entry.zip64 || ![0, 8].includes(compressionMethod) ||
          (kind && kind !== (directory ? 4 : 8)) || (entry.externalFileAttributes & 0x408) ||
          (directory && size)) throw new ArchiveError('Encrypted, ZIP64, link or special entries are unsupported.')
      expanded += size
      compressed += compressedSize
      if (expanded > limits.expanded || compressed > file.size || size > compressedSize * limits.ratio ||
          (!directory && ++files > limits.files)) throw new ArchiveError('ZIP exceeds file, byte or compression ratio limits.')
      const path = entry.filename.normalize('NFC').replace(/\/$/, '')
      const parts = path.split('/')
      chars += path.length
      if (path.length > 4096 || chars > 1_000_000 || parts.length > limits.depth ||
          /[:\\\p{Cc}\p{Bidi_Control}\uFFFD]/u.test(path) || parts.some(p => !p || /[. ]$/.test(p)) ||
          seen.has(path)) throw new ArchiveError('Unsafe or duplicate ZIP path.')
      seen.add(path)
      if (parts.includes('__MACOSX') || /^(?:\.DS_Store|Thumbs\.db)$/i.test(parts.at(-1)!)) continue
      entries.push({ path, directory, size })
      if (!entry.directory) sources.set(path, entry)
    }
    const root = entries[0]?.path.split('/')[0]
    // A wrapper must never hide a sensitive, dependency or generated ancestor.
    const wrapper = root && entries.some(e => e.path.startsWith(root + '/')) &&
      entries.every(e => e.path.startsWith(root + '/') || (e.directory && e.path === root)) &&
      !excludedFolder(root) ? root : ''
    const normalized = wrapper ? entries.filter(e => e.path !== wrapper)
      .map(e => ({ ...e, path: e.path.slice(wrapper.length + 1) })) : entries
    const tree = await assembleTree(normalized, {
      repositoryId: 'zip:' + crypto.randomUUID(), repositoryName: wrapper || file.name.slice(0, -4) || file.name,
      owner: null, branch: null, treeSha: null, truncated: false,
    }, signal, limits.files)
    if (tree.partial) throw new ArchiveError('Conflicting paths or too many folders in the ZIP.')
    const allowed = new Set(tree.nodes.filter(n => fileEligibility(n).eligible).map(n => n.path))
    return {
      tree,
      async read(path: string, abort: AbortSignal, remaining: number) {
        const entry = sources.get(wrapper ? wrapper + '/' + path : path)
        if (!allowed.has(path) || !entry) throw new ArchiveError('Excluded ZIP entry.')
        return extract(entry, abort, remaining)
      },
    }
  } finally {
    await reader.close()
  }
}
