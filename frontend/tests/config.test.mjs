import assert from 'node:assert/strict'
import test from 'node:test'
import { readAppConfig } from '../src/config/app.config.ts'

test('missing settings default to browser with AI disabled', () => {
  assert.deepEqual(readAppConfig(), {
    appName: 'RepoMind AI',
    executionMode: 'browser',
    localApiUrl: null,
    enableAI: false,
    limits: { maxRepositoryFiles: 2000, maxFileSizeKB: 512, maxRepositorySizeMB: 50 },
  })
})

test('local mode requires explicit selection and accepts a loopback origin', () => {
  const local = readAppConfig({ VITE_EXECUTION_MODE: 'local', VITE_LOCAL_API_URL: 'http://localhost:8100/' })
  assert.equal(local.executionMode, 'local')
  assert.equal(local.localApiUrl, 'http://localhost:8100')
  assert.equal(readAppConfig({ VITE_EXECUTION_MODE: 'other' }).executionMode, 'browser')
})

test('unsafe or malformed API origins fall back to loopback', () => {
  for (const url of ['https://localhost.example', 'http://user@localhost', 'http://localhost:65536', 'http://127.0.0.1/path']) {
    assert.equal(readAppConfig({ VITE_EXECUTION_MODE: 'local', VITE_LOCAL_API_URL: url }).localApiUrl,
      'http://127.0.0.1:8000')
  }
})

test('partial settings preserve defaults and accept positive decimal limits', () => {
  const config = readAppConfig({ VITE_APP_NAME: ' Test ', VITE_MAX_FILE_SIZE_KB: '64' })
  assert.equal(config.appName, 'Test')
  assert.deepEqual(config.limits, { maxRepositoryFiles: 2000, maxFileSizeKB: 64, maxRepositorySizeMB: 50 })
})

test('invalid limits revert to defaults', () => {
  for (const value of ['', '0', '-2', '1.2', '1e3', '32KB', 'Infinity', '9007199254740992']) {
    assert.deepEqual(readAppConfig({
      VITE_MAX_REPOSITORY_FILES: value,
      VITE_MAX_FILE_SIZE_KB: value,
      VITE_MAX_REPOSITORY_SIZE_MB: value,
    }).limits, readAppConfig().limits)
  }
})

test('only explicit true enables the reserved AI flag', () => {
  for (const value of ['false', 'FALSE', 'yes', '1', '']) {
    assert.equal(readAppConfig({ VITE_ENABLE_AI: value }).enableAI, false)
  }
  assert.equal(readAppConfig({ VITE_ENABLE_AI: ' TRUE ' }).enableAI, true)
})

test('browser startup never probes the local API', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network call'))
  const { appConfig } = await import('../src/config/app.config.ts?startup')
  assert.equal(appConfig.localApiUrl, null)
  const config = readAppConfig({ VITE_EXECUTION_MODE: 'browser', VITE_LOCAL_API_URL: 'http://localhost:8000' })
  assert.equal(config.localApiUrl, null)
  assert.equal(fetch.mock.callCount(), 0)
})
