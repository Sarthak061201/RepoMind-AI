import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32, deflateRawSync } from 'node:zlib'
import { extract, inspectArchive } from '../src/services/ingestion/zipArchive.ts'
import { zipLimits } from '../src/services/ingestion/ingestionLimits.ts'
import { planRepository } from '../src/services/ingestion/plan.ts'
import { createWorkspace } from '../src/workspace/workspace.ts'
import { validRequest } from '../src/workers/workerProtocol.ts'

const { AbortController, File, Buffer } = globalThis
const signal = new AbortController().signal

// Independent tiny ZIP fixtures allow deliberately malformed headers and duplicate names.
function zip(entries) {
  const local = [], central = []
  let offset = 0
  for (const [name, content = '', mode = name.endsWith('/') ? 0o40755 : 0o100644, flags = 2048] of entries) {
    const path = Buffer.from(name)
    const data = Buffer.from(content)
    const packed = content ? deflateRawSync(data) : data
    const header = Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(flags, 6)
    header.writeUInt16LE(content ? 8 : 0, 8)
    header.writeUInt32LE(crc32(data), 14)
    header.writeUInt32LE(packed.length, 18)
    header.writeUInt32LE(data.length, 22)
    header.writeUInt16LE(path.length, 26)
    const index = Buffer.alloc(46)
    index.writeUInt32LE(0x02014b50)
    index.writeUInt16LE(0x314, 4)
    header.copy(index, 6, 4)
    index.writeUInt16LE(mode, 40)
    index.writeUInt32LE(offset, 42)
    local.push(header, path, packed)
    central.push(index, path)
    offset += header.length + path.length + packed.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(Buffer.concat(central).length, 12)
  end.writeUInt32LE(offset, 16)
  return new File([...local, ...central, end], 'demo.zip')
}

test('ZIP inventory unwraps a common root, preserves Unicode and empty folders, isolates snapshots', async () => {
  const file = zip([['demo/'], ['demo/src/β.ts', 'const β = 1'], ['demo/empty/'], ['__MACOSX/a'], ['demo/.gitignore']])
  const a = await inspectArchive(file, signal)
  const b = await inspectArchive(file, signal)
  assert.notEqual(a.tree.repositoryId, b.tree.repositoryId)
  assert.equal(a.tree.branch, null)
  assert.equal(a.tree.owner, null)
  assert.equal(a.tree.treeSha, null)
  assert.equal(a.tree.totalDirectories, 2)
  assert.equal(a.tree.totalFiles, 2)
  assert.ok(a.tree.nodes.every(n => n.sha === null))
  for (let i = 0; i < 2; i++) assert.equal((await a.read('src/β.ts', signal, 100)).text, 'const β = 1')
  const request = { jobId: 2, type: 'PROCESS_FILE', content: '', last: true, path: '.gitignore',
    repositoryId: a.tree.repositoryId, treeSha: null, blobSha: null }
  assert.equal(validRequest(request), true)
  assert.ok(validRequest({ ...request, budget: { remaining: 0, bytes: 0 } }))
  for (const budget of [{ remaining: -1, bytes: 1 }, { remaining: 1, bytes: 1e9 }, { remaining: 1, bytes: 1, extra: 0 }]) {
    assert.equal(validRequest({ ...request, budget }), false)
  }
  assert.equal(validRequest({ ...request, blobSha: '0'.repeat(40) }), false)
  assert.equal(validRequest({ ...request, repositoryId: 'zip:abc' }), false)
})

test('multiple roots, folder boundaries, exclusions and inert local content', async t => {
  const network = t.mock.method(globalThis, 'fetch', () => { throw Error() })
  const script = 'globalThis.untrustedRan = true'
  const archive = await inspectArchive(zip([['src/a.js', script], ['src2/b.py'], ['.env'], ['a.zip'], ['docs.md']]), signal)
  const plan = planRepository({ kind: 'zip', tree: archive.tree }, [], 'src')
  assert.deepEqual(plan.queue.map(n => n.path), ['src/a.js'])
  assert.equal(plan.requests, 0)
  assert.equal((await archive.read('src/a.js', signal, 100)).text, script)
  for (const name of ['.env', 'a.zip', 'absent.txt']) await assert.rejects(archive.read(name, signal, 100))
  assert.equal(globalThis.untrustedRan, undefined)
  assert.equal(network.mock.callCount(), 0)
})

for (const root of ['.aws', 'node_modules', 'dist', '.env']) test('wrapper cannot remove ' + root + ' exclusion', async () => {
  const { tree } = await inspectArchive(zip([[root + '/file.js']]), signal)
  assert.equal(planRepository({ tree, kind: 'zip' }, []).queue.length, 0)
})

test('empty ZIP has zero eligible files', async () => {
  const { tree } = await inspectArchive(zip([]), signal)
  assert.equal(tree.totalFiles, 0)
  assert.equal(planRepository({ tree, kind: 'zip' }, []).remaining, 0)
})

for (const [label, entries] of [
  ['duplicate', [['x.py'], ['x.py']]], ['Unicode collision', [['é.js'], ['e\u0301.js']]],
  ['file/folder conflict', [['a'], ['a/b.js']]], ['symlink', [['a.js', 'x', 0o120777]]],
  ['device', [['a.js', 'x', 0o20644]]], ['encryption', [['a.js', 'x', undefined, 2049]]],
  ...['../a.ts', 'a/../../x', '/root', 'a//b', 'a\\b', '\\\\host\\a', 'C:/x', 'a\0.js', 'a/'.repeat(65) + 'b.js']
    .map((path, i) => ['unsafe name ' + i, [[path]]]),
]) test('rejects ' + label, async () => {
  await assert.rejects(inspectArchive(zip(entries), signal))
})

test('invalid ZIP, wrong extension and binary UTF-8 source', async () => {
  await assert.rejects(inspectArchive(new File(['invalid'], 'demo.zip'), signal))
  await assert.rejects(inspectArchive(new File([zip([])], 'demo.txt'), signal))
  const archive = await inspectArchive(zip([['a.ts', 'a\0']]), signal)
  await assert.rejects(archive.read('a.ts', signal, 20))
})

for (const cap of ['entries', 'files', 'expanded', 'upload', 'ratio', 'depth']) test('small simulated ZIP cap for ' + cap, async () => {
  await assert.rejects(inspectArchive(zip([['src/a.ts', 'abc'], ['b.ts', 'ccc']]), signal, { ...zipLimits, [cap]: 0 }))
})

test('actual streaming bytes and remaining budget are checked independently', async () => {
  let calls = 0
  const entry = { compressedSize: 2, uncompressedSize: 2, async getData(stream) {
    calls++
    const writer = stream.getWriter()
    await writer.write(Uint8Array.of(65, 66))
    await writer.write(Uint8Array.of(67))
  } }
  await assert.rejects(extract(entry, signal, 1), /size limit/)
  assert.equal(calls, 0)
  await assert.rejects(extract(entry, signal, 2), /expansion/)
})

test('cancellation interrupts the next decompressed chunk', async () => {
  const controller = new AbortController()
  const entry = { compressedSize: 2, uncompressedSize: 2, async getData(stream) {
    const writer = stream.getWriter()
    await writer.write(Uint8Array.of(65))
    controller.abort()
    await writer.write(Uint8Array.of(66))
  } }
  await assert.rejects(extract(entry, controller.signal, 2), { name: 'AbortError' })
})

test('switching providers aborts inspection, terminates worker and ignores stale ZIP replies', async t => {
  const workers = []
  const original = globalThis.Worker
  globalThis.Worker = class {
    constructor() { workers.push(this) }
    postMessage() {}
    terminate() { this.closed = true }
  }
  t.after(() => { globalThis.Worker = original })
  const workspace = createWorkspace()
  workspace.switchMode('zip')
  workspace.choose(zip([['test.js']]))
  const pending = workspace.loadZip()
  workspace.switchMode('github')
  await pending
  const [worker] = workers
  assert.equal(worker.closed, true)
  worker.onmessage({ data: { id: 1, value: {} } })
  assert.equal(workspace.snapshot().tree.tree, undefined)
  assert.equal(workspace.snapshot().archive, undefined)
  workspace.dispose()
})

test('CRC mismatch rejects the entry without poisoning a valid sibling', async () => {
  const bytes = Buffer.from(await zip([['a.txt', 'abc'], ['b.txt', 'ok']]).arrayBuffer())
  bytes.writeUInt32LE(1, 14)
  bytes.writeUInt32LE(1, bytes.indexOf(Buffer.from([80, 75, 1, 2])) + 16)
  const archive = await inspectArchive(new File([bytes], 'demo.zip'), signal)
  await assert.rejects(archive.read('a.txt', signal, 100))
  assert.equal((await archive.read('b.txt', signal, 100)).text, 'ok')
})

test('valid inputs still reject non-UTF8, LFS and over-budget reads before publication', async () => {
  const archive = await inspectArchive(zip([['a.txt', Buffer.from([255])],
    ['b.txt', 'version https://git-lfs.github.com/spec/v1\n'], ['c.txt', 'four']]), signal)
  await assert.rejects(archive.read('a.txt', signal, 100))
  await assert.rejects(archive.read('b.txt', signal, 100))
  await assert.rejects(archive.read('c.txt', signal, 3))
})
