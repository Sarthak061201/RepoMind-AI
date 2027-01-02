import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick } from 'node:timers/promises'
import { createRepositoryService } from '../src/services/github/repositoryService.ts'
import { getRepository, readLimits } from '../src/services/github/githubClient.ts'
import { compact, formatSize, statistics } from '../src/utils/repositoryFormat.ts'

const { Response, Headers, AbortController, setTimeout } = globalThis
const url = 'github.com/org/project.git'
const date = '2025-01-01T00:00:00Z'
function fixture(name = 'Project') {
  return {
    id: 9, name, full_name: 'Org/' + name, html_url: 'https://github.com/Org/' + name,
    owner: { login: 'Org', html_url: 'https://github.com/Org' },
    private: false, visibility: 'public', description: 'Example', language: 'Go', default_branch: 'main',
    license: { name: 'MIT' }, archived: false, disabled: false, fork: false,
    stargazers_count: 12500, watchers_count: 12500, subscribers_count: 3, forks_count: 50,
    open_issues_count: 10, size: 1536, topics: ['example'], created_at: date, updated_at: date, pushed_at: date,
  }
}

function setup(t, respond = () => Response.json(fixture()), timeout) {
  const fetch = t.mock.method(globalThis, 'fetch', respond)
  const states = []
  const service = createRepositoryService(state => states.push(state), timeout)
  t.after(service.stop)
  return { ...service, last: () => states.at(-1), calls: () => fetch.mock.calls }
}

test('one credential-free request maps canonical public metadata without analysis fields', async t => {
  const { load, last, calls } = setup(t)
  load(url)
  assert.equal(last().status, 'loading')
  await tick()
  assert.equal(calls().length, 1)
  const [endpoint, options] = calls()[0].arguments
  assert.equal(endpoint, 'https://api.github.com/repos/org/project')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.redirect, 'error')
  assert.equal(options.cache, 'no-store')
  assert.deepEqual(options.headers, { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' })
  const repo = last().details
  assert.ok(Date.parse(repo.fetchedAt))
  assert.deepEqual(repo, {
    id: 9, name: 'Project', fullName: 'Org/Project', owner: 'Org', ownerUrl: 'https://github.com/Org',
    url: 'https://github.com/Org/Project', primaryLanguage: 'Go', description: 'Example', defaultBranch: 'main',
    license: 'MIT', private: false, visibility: 'public', archived: false, disabled: false, fork: false,
    stars: 12500, watchers: 3, forks: 50, openIssuesAndPullRequests: 10, sizeKB: 1536, topics: ['example'],
    createdAt: date, updatedAt: date, pushedAt: date, fetchedAt: repo.fetchedAt,
  })
  assert.deepEqual(statistics(repo).slice(2), [['Watchers', 3], ['Open issues and pull requests', 10]])
  assert.equal(compact.format(repo.stars), '12.5K')
  assert.equal(formatSize(repo.sizeKB), '1.5 MB')
  assert.equal(formatSize(1048576), '1 GB')
})

test('empty archived fork preserves zero and unknown values', async t => {
  const { load, last } = setup(t, () => Response.json({ ...fixture(), description: null, language: null,
    pushed_at: null, license: null, topics: [], archived: true, fork: true, size: 0,
    stargazers_count: 0, subscribers_count: undefined }))
  load(url)
  await tick()
  const repo = last().details
  assert.equal(repo.stars, 0)
  assert.equal(formatSize(repo.sizeKB), '0 KB')
  assert.ok(repo.archived && repo.fork)
  assert.deepEqual(repo.topics, [])
  for (const field of ['description', 'primaryLanguage', 'license', 'pushedAt', 'watchers']) assert.equal(repo[field], null)
})

test('invalid input is stopped at both boundaries', async t => {
  const { load, calls } = setup(t)
  assert.match(load(''), /enter/i)
  assert.match(load('github.com/org/../repo'), /valid/i)
  await assert.rejects(getRepository('https://evil.example/org/repo', new AbortController().signal), { code: 'invalid' })
  assert.equal(calls().length, 0)
})

for (const [code, respond] of [
  ['unavailable', () => new Response('secret', { status: 404 })],
  ['forbidden', () => new Response('secret', { status: 403 })],
  ['server', () => new Response('secret', { status: 500 })],
  ['network', () => { throw Error('secret') }],
  ['invalid', () => new Response('{secret')],
]) {
  test(code + ' failures are sanitized and never cached', async t => {
    const { load, last, calls } = setup(t, respond)
    load(url)
    await tick()
    assert.equal(last().error.code, code)
    assert.doesNotMatch(last().error.message, /secret/)
    load(url)
    assert.equal(calls().length, 2)
    await tick()
  })
}

test('malformed, missing, private, mismatched and unsafe fields are rejected', async t => {
  let data
  const { load, last } = setup(t, () => Response.json(data))
  for (data of [[], {}, fixture('Other'), ...[
    { private: true }, { visibility: 'internal' }, { size: -1 }, { name: undefined },
    { topics: [{}] }, { html_url: 'javascript:alert(1)' }, { owner: { login: 'Org', html_url: 'https://evil.example' } },
    { created_at: 'bad' }, { subscribers_count: '10' },
  ].map(fields => ({ ...fixture(), ...fields }))]) {
    load(url)
    await tick()
    assert.equal(last().error.code, 'invalid')
  }
})

test('duplicates coalesce and late answers cannot overwrite the current repository', async t => {
  const pending = Promise.withResolvers()
  const { load, calls, last } = setup(t, endpoint => endpoint.endsWith('project') ? pending.promise : Response.json(fixture('next')))
  load(url)
  load(url.toUpperCase())
  assert.equal(calls().length, 1)
  load('github.com/org/next')
  assert.ok(calls()[0].arguments[1].signal.aborted)
  await tick()
  pending.resolve(Response.json(fixture()))
  await tick()
  assert.equal(last().details.name, 'next')
})

for (const action of ['cancel', 'reset', 'stop', 'timeout']) {
  test(action + ' aborts fetch and suppresses late completion', async t => {
    const pending = Promise.withResolvers()
    const service = setup(t, () => pending.promise, 5)
    service.load(url)
    if (action === 'timeout') await new Promise(resolve => setTimeout(resolve, 15))
    else service[action](true)
    assert.ok(service.calls()[0].arguments[1].signal.aborted)
    pending.resolve(Response.json(fixture()))
    await tick()
    if (action === 'timeout') assert.equal(service.last().error.code, 'timeout')
    else assert.equal(service.last().status, { cancel: 'cancelled', reset: 'idle', stop: 'loading' }[action])
  })
}

test('case-insensitive cache omits old quota, refresh bypasses it, clear and expiry evict', async t => {
  const { load, last, reset, calls } = setup(t)
  load(url)
  await tick()
  const fetched = last().details
  load('https://github.com/ORG/Project/')
  assert.equal(last().details, fetched)
  assert.equal(last().limits, null)
  assert.equal(calls().length, 1)
  load(url, true)
  await tick()
  assert.equal(calls().length, 2)
  reset(true)
  assert.equal(last().status, 'idle')
  load(url)
  await tick()
  assert.equal(calls().length, 3)
  const later = Date.parse(last().details.fetchedAt) + 300000
  t.mock.method(Date, 'now', () => later)
  load(url)
  await tick()
  assert.equal(calls().length, 4)
})

test('the 21st repository evicts the oldest entry', async t => {
  const { load, calls } = setup(t, endpoint => Response.json(fixture(endpoint.split('/').at(-1))))
  for (let i = 0; i <= 20; i++) {
    load('github.com/org/r' + i)
    await tick()
  }
  load('github.com/org/r1')
  assert.equal(calls().length, 21)
  load('github.com/org/r0')
  await tick()
  assert.equal(calls().length, 22)
})

test('headers preserve zero, convert epochs and ignore unavailable values', () => {
  assert.deepEqual(readLimits(new Headers()), { limit: null, remaining: null, resetAt: null, retryAt: null })
  assert.deepEqual(readLimits(new Headers({ 'X-RateLimit-Limit': '60', 'X-RateLimit-Remaining': '0',
    'X-RateLimit-Reset': '2000000000', 'Retry-After': 'Wed, 01 Jan 2025 00:00:00 GMT' })),
  { limit: 60, remaining: 0, resetAt: 2000000000000, retryAt: Date.parse(date) })
})

test('last success, exhausted 403, secondary limit and 429 gate even manual refresh until retry', async t => {
  let now = 1000000
  t.mock.method(Date, 'now', () => now)
  let response
  const { load, last, calls, reset } = setup(t, () => response)
  for (const [status, headers, delay] of [
    [200, { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1010' }, 10],
    [403, { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1050' }, 40],
    [403, {}, 60], [429, { 'Retry-After': '120' }, 120],
  ]) {
    response = Response.json(status === 200 ? fixture() : { message: 'secondary rate limit' }, { status, headers })
    const before = calls().length
    load(url, true)
    await tick()
    assert.equal(last().status, status === 200 ? 'success' : 'error')
    reset(true)
    load(url, true)
    assert.equal(last().error.code, 'limited')
    assert.equal(last().error.retryAt, now + delay * 1000)
    assert.equal(calls().length, before + 1)
    now += delay * 1000
  }
})
