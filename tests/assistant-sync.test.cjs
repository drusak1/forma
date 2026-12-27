const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
const { assistantSync } = require('../desktop/assistant-sync.cjs')
test('assistant: only picked directory, no hidden files or symlinks, no changed PDF, no duplicate arXiv links', async (t) => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'assistant-test-')))
  t.after(() => fs.rm(tmp, { recursive: true, force: true }))
  const base = path.join(tmp, 'profile'),
    dir = path.join(tmp, 'Books')
  await fs.mkdir(base)
  await fs.mkdir(dir)
  const f = path.join(dir, 'source.pdf')
  await fs.writeFile(f, '%PDF-test')
  await fs.writeFile(path.join(tmp, 'private.pdf'), '%PDF-private')
  await fs.symlink(path.join(tmp, 'private.pdf'), path.join(dir, 'ignore.pdf'))
  await fs.writeFile(path.join(dir, '.hidden.pdf'), '%PDF-obscure')
  await fs.writeFile(
    path.join(dir, 'papers.md'),
    '[A](https://arxiv.org/abs/1706.03762)\nhttps://arxiv.org/pdf/1706.03762v4.pdf',
  )
  const db = new Map(),
    run = assistantSync(base, db, async () => 10)
  const first = (await run({ op: 'scan' }, () => dir)).syncScan
  assert.equal(first.rows.length, 1)
  const plan = (await run({ op: 'scan', reuse: true, links: true })).syncScan
  assert.equal(plan.rows.length, 2)
  assert.equal(plan.duplicates, 1)
  const items = plan.rows.map(({ kind, token }) => ({ kind, token }))
  await fs.writeFile(f, '%PDF-replaced')
  assert((await run({ op: 'store', id: plan.id, items })).error)
  assert.equal(await fs.readFile(f, 'utf8'), '%PDF-replaced')
  await run({ op: 'forget' })
  assert((await run({ op: 'store', id: plan.id, items })).error)
  assert.equal((await run({ op: 'folder' })).value, '')
})
test('Obsidian URI is a picker hint, without traversing outside a vault', async (t) => {
  const { pickerHint } = require('../desktop/assistant-sync.cjs'),
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'obs-test-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  await fs.mkdir(path.join(root, 'obsidian'))
  await fs.writeFile(
    path.join(root, 'obsidian/obsidian.json'),
    JSON.stringify({ vaults: { id1: { path: '/local/My Vault' } } }),
  )
  assert.equal(
    await pickerHint('obsidian://open?vault=My%20Vault&file=Books%2FIndex.md', root),
    '/local/My Vault/Books',
  )
  assert.equal(await pickerHint('obsidian://open?vault=id1&file=..%2Fother', root), undefined)
})
