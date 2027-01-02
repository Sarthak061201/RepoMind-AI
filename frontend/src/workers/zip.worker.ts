import { ArchiveError, inspectArchive } from '../services/ingestion/zipArchive.ts'
import { GitHubError } from '../services/github/githubClient.ts'

let archive: Awaited<ReturnType<typeof inspectArchive>> | undefined
const pending = new Map<number, AbortController>()

self.onmessage = async ({ data }) => {
  const { id, file, path, cancel, remaining } = data
  if (cancel) return pending.get(id)?.abort()
  const controller = new AbortController()
  pending.set(id, controller)
  try {
    if (file) {
      archive = await inspectArchive(file, controller.signal)
      self.postMessage({ id, value: archive.tree })
    } else {
      const value = await archive!.read(path, controller.signal, remaining)
      self.postMessage({ id, value })
    }
  } catch (error) {
    const message = error instanceof ArchiveError || error instanceof GitHubError ? error.message :
      file ? 'Invalid or unsafe ZIP. Check paths, duplicate names and archive format.' :
        'Unreadable ZIP entry. Check integrity and UTF-8 encoding.'
    self.postMessage({ id, message })
  } finally {
    pending.delete(id)
  }
}
