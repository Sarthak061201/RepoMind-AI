import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, readPreferences, resetPreferences, savePreferences } from '../src/preferences.ts'
import { findRoute, resources, routes, tools } from '../src/config/navigation.ts'

function storage(t) {
  const entries = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key),
    },
  })
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'))
  return entries
}

test('dark and expanded are default, all themes round-trip', t => {
  storage(t)
  assert.deepEqual(readPreferences(), defaults)
  for (const theme of ['light', 'dark', 'system']) {
    assert.equal(savePreferences({ theme }), true)
    assert.equal(readPreferences().theme, theme)
  }
})

test('invalid theme and sidebar values fail independently', t => {
  const entries = storage(t)
  entries.set('repomind.theme', 'LIGHT')
  savePreferences({ sidebar: 'collapsed' })
  assert.deepEqual(readPreferences(), { theme: 'dark', sidebar: 'collapsed' })
  entries.set('repomind.sidebar', 'hidden')
  savePreferences({ theme: 'light' })
  assert.deepEqual(readPreferences(), { theme: 'light', sidebar: 'expanded' })
})

test('reset removes only interface preferences', t => {
  const entries = storage(t)
  entries.set('unrelated', 'keep')
  entries.set('repomind.other', 'keep')
  savePreferences({ theme: 'system', sidebar: 'collapsed' })
  assert.equal(resetPreferences(), true)
  assert.deepEqual([...entries.keys()], ['unrelated', 'repomind.other'])
  assert.deepEqual(readPreferences(), defaults)
})

test('blocked storage is safe to read, write and reset', t => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('blocked') },
  })
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'))
  assert.deepEqual(readPreferences(), defaults)
  assert.equal(savePreferences({ theme: 'light' }), false)
  assert.equal(resetPreferences(), false)
})

test('all workspace routes are unique and tools resolve to the sidebar entries', () => {
  assert.deepEqual(routes.map(route => route.path),
    ['/dashboard', '/explorer', '/graph', '/impact', '/security', '/assistant', '/settings', '/help'])
  for (const tool of tools) assert.equal(findRoute(tool.path + '/'), tool)
  assert.equal(findRoute('/unknown'), undefined)
})

test('resource links point at project files on main', () => {
  const root = 'https://github.com/Sarthak061201/RepoMind-AI'
  const pages = ['README.md', 'docs/architecture.md', 'docs/roadmap.md', 'SECURITY.md']
  assert.deepEqual(resources.map(([, href]) => href), [root, ...pages.map(path => root + '/blob/main/' + path)])
})
