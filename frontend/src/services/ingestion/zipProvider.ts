import type { RepositoryTree } from '../../types/repositoryTree'
import { aggregateBytes, fileEligibility } from '../../utils/fileEligibility.ts'
import type { RepositoryProvider } from './repositoryProvider'

export class ZipError extends Error {}

export async function zipProvider(file: File, signal: AbortSignal): Promise<RepositoryProvider> {
  signal.throwIfAborted()
  const worker = new Worker(new URL('../../workers/zip.worker.ts', import.meta.url), { type: 'module' })
  let sequence = 0, closed = false
  const pending = new Map<number, (value: unknown, message?: string) => void>()
  function dispose() {
    closed = true
    worker.terminate()
    for (const finish of pending.values()) finish(null, 'The ZIP worker stopped. Reload the archive.')
  }
  worker.onerror = worker.onmessageerror = dispose
  worker.onmessage = ({ data }) => pending.get(data.id)?.(data.value, data.message)

  function call<T>(payload: object, abort: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      abort.throwIfAborted()
      if (closed) throw new ZipError('Reload the ZIP archive.')
      const id = ++sequence
      const timer = setTimeout(dispose, 30_000)
      function cancel() {
        worker.postMessage({ id, cancel: true })
        finish(null, 'ZIP operation cancelled.')
      }
      function finish(value: unknown, message?: string) {
        clearTimeout(timer)
        pending.delete(id)
        abort.removeEventListener('abort', cancel)
        if (message) reject(new ZipError(message))
        else resolve(value as T)
      }
      pending.set(id, finish)
      abort.addEventListener('abort', cancel)
      worker.postMessage({ ...payload, id })
    })
  }

  try {
    const tree = await call<RepositoryTree>({ file }, signal)
    signal.throwIfAborted()
    return {
      kind: 'zip', tree, dispose,
      accepts: node => !!node.local && tree.nodes.includes(node),
      async read(node, abort) {
        if (!node.local || !tree.nodes.includes(node) || !fileEligibility(node).eligible) throw new ZipError('Excluded ZIP entry.')
        const data = await call<{ text: string; bytes: number }>({ path: node.path, remaining: Math.min(node.size!, aggregateBytes) }, abort)
        return { data, limits: null }
      },
    }
  } catch (error) {
    dispose()
    throw error
  }
}
