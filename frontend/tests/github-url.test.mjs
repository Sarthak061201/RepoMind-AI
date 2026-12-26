import assert from 'node:assert/strict'
import test from 'node:test'
import { parseGitHubUrl } from '../src/utils/githubUrl.ts'

const homepage = 'https://github.com/Owner-1/My_repo.v2-main'

test('supported URL forms preserve identity and normalize to the same HTTPS address', () => {
  for (const input of [
    homepage, homepage + '/', homepage + '.git', homepage + '.git/',
    '  ' + homepage + '\n', homepage.replace('github', 'www.github'),
    homepage.slice(8), 'www.github.com/Owner-1/My_repo.v2-main',
    'HTTPS://GITHUB.COM/Owner-1/My_repo.v2-main',
  ]) {
    assert.deepEqual(parseGitHubUrl(input), {
      ok: true,
      identity: { owner: 'Owner-1', name: 'My_repo.v2-main', identifier: 'Owner-1/My_repo.v2-main', url: homepage },
    })
  }
})

test('only the terminal clone suffix is stripped, including for dot-prefixed names', () => {
  for (const name of ['.github', 'docs.git.notes', 'a', 'one_two', 'owner.github.io']) {
    const result = parseGitHubUrl('github.com/a/' + name + '.git')
    assert.equal(result.identity.name, name)
    assert.deepEqual(parseGitHubUrl(result.identity.url), result)
  }
})

function reject(inputs) {
  for (const input of inputs) {
    const result = parseGitHubUrl(input)
    assert.equal(result.ok, false)
    assert.equal(typeof result.error, 'string')
    assert.equal('identity' in result, false)
  }
}

test('empty values and missing path components give actionable feedback', () => {
  for (const value of ['', '   ']) assert.match(parseGitHubUrl(value).error, /Please enter/)
  for (const path of ['', '/', '/owner', '/owner/', '//project', '/owner/.git']) {
    assert.match(parseGitHubUrl('https://github.com' + path).error, /owner and repository/)
  }
})

test('hostname matching uses the entire host and rejects ambiguous authorities', () => {
  reject(['example.org', 'github.com.example.org', 'badgithub.com', 'api.github.com',
    'github.com.', 'github%2ecom', 'github.com:9000', 'github.com:', 'github.com:443',
    'github.com@other.com', 'user@github.com', 'user:secret@github.com', '@github.com']
    .map(host => 'https://' + host + '/a/b'))
  assert.match(parseGitHubUrl('https://example.org/a/b').error, /from github.com/)
  assert.doesNotMatch(parseGitHubUrl('https://user:secret@github.com/a/b').error, /secret/)
})

test('malformed URLs, unsupported protocols and excessive input are rejected', () => {
  reject(['not a URL', 'https:/github.com/a/b', 'https:///github.com/a/b', '//github.com/a/b',
    'http://github.com/a/b', 'ssh://github.com/a/b', 'git@github.com:a/b.git',
    'javascript:alert(1)', 'file:///a/b', 'github.com/a/' + 'x'.repeat(513),
    'github.com/owner/n a', 'github.com/own\ner/name', 'github.com/-a/b'])
})

test('repository subpages, query strings and fragments cannot become homepages', () => {
  for (const tail of ['/blob/main/a.ts', '/tree/main', '/issues/1', '/pull/3', '/settings', '//']) {
    assert.match(parseGitHubUrl(homepage + tail).error, /homepage/)
  }
  reject(['?', '#', '?ref=main', '#readme'].map(suffix => homepage + suffix))
  reject(['settings/profile', 'orgs/example', 'topics/react', 'marketplace/apps', 'users/test']
    .map(path => 'github.com/' + path))
})

test('raw traversal, encoded separators and backslashes are rejected before URL normalization', () => {
  reject(['a/.', 'a/..', 'a/...', 'a/../b/c', 'a/%2e%2e', 'a/b%2Fc', 'a/b%5cc',
    'a/b%252fc', 'a/b\\c', 'a//b', 'a/..git', 'a/name.git.git'].map(path => 'github.com/' + path))
})
