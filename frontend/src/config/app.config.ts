import type { ExecutionMode } from '../types/repository'

type PublicEnv = Readonly<Record<string, unknown>>

function positiveInteger(value: unknown, fallback: number): number {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value.trim())) return fallback
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : fallback
}

function localOrigin(value: unknown): string {
  const fallback = 'http://127.0.0.1:8000'
  if (typeof value !== 'string') return fallback
  const match = /^(https?):\/\/(localhost|127\.0\.0\.1|\[::1\])(:([1-9]\d{0,4}))?\/?$/i.exec(value.trim())
  if (!match || Number(match[4]) > 65535) return fallback
  return new URL(value.trim()).origin
}

/** Pure build-time settings. Browser builds expose no usable backend origin. */
export function readAppConfig(env: PublicEnv = {}) {
  const executionMode: ExecutionMode = env.VITE_EXECUTION_MODE === 'local' ? 'local' : 'browser'
  const name = typeof env.VITE_APP_NAME === 'string' ? env.VITE_APP_NAME.trim() : ''
  return {
    appName: name || 'RepoMind AI',
    executionMode,
    localApiUrl: executionMode === 'local' ? localOrigin(env.VITE_LOCAL_API_URL) : null,
    enableAI: typeof env.VITE_ENABLE_AI === 'string'
      && env.VITE_ENABLE_AI.trim().toLowerCase() === 'true',
    limits: {
      maxRepositoryFiles: positiveInteger(env.VITE_MAX_REPOSITORY_FILES, 2000),
      maxFileSizeKB: positiveInteger(env.VITE_MAX_FILE_SIZE_KB, 512),
      maxRepositorySizeMB: positiveInteger(env.VITE_MAX_REPOSITORY_SIZE_MB, 50),
    },
  } as const
}

// Reference individual keys so unrelated VITE_ values stay out of the bundle.
export const appConfig = readAppConfig({
  VITE_APP_NAME: import.meta.env?.VITE_APP_NAME,
  VITE_EXECUTION_MODE: import.meta.env?.VITE_EXECUTION_MODE,
  VITE_LOCAL_API_URL: import.meta.env?.VITE_LOCAL_API_URL,
  VITE_ENABLE_AI: import.meta.env?.VITE_ENABLE_AI,
  VITE_MAX_REPOSITORY_FILES: import.meta.env?.VITE_MAX_REPOSITORY_FILES,
  VITE_MAX_FILE_SIZE_KB: import.meta.env?.VITE_MAX_FILE_SIZE_KB,
  VITE_MAX_REPOSITORY_SIZE_MB: import.meta.env?.VITE_MAX_REPOSITORY_SIZE_MB,
})
