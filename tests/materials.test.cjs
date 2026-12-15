const test = require('node:test')
const assert = require('node:assert/strict')
const {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
  rmSync,
  realpathSync,
  unlinkSync,
} = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { materials, loadURL, attachSources, week } = require('../desktop/materials.cjs')
const { store } = require('../desktop/storage.cjs')
const link = 'https://docs.google.com/document/d/1234_56789-Test/edit?usp=sharing'
function setup(t, opts) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-materials-')))
  const db = store(':memory:')
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { dir, id: randomUUID(), db, m: materials(db, opts) }
}
test('weekly updates: one download, last good copy on error, catch-up, disconnect', async (t) => {
  let n = 0,
    now = 100,
    timedOut = false
  const opts = {
    download: async () => {
      n++
      if (timedOut) throw Error('offline')
      return `zajęcia ${n}`
    },
    now: () => now,
  }
  const { m, id, db } = setup(t, opts)
  await m.configure(id, { link })
  const restarted = materials(db, opts)
  now += week - 1
  assert.equal((await restarted.context(id, '')).document.parts[0].text, 'zajęcia 1')
  assert.equal(n, 1)
  now++
  await Promise.all([restarted.refresh(id), restarted.refresh(id)])
  assert.equal(n, 2)
  timedOut = true
  now += week
  const stale = (await restarted.context(id, '')).document
  assert.equal(stale.parts[0].text, 'zajęcia 2')
  assert.equal(stale.stale, true)
  await restarted.refresh(id)
  assert.equal(n, 3)
  timedOut = false
  now += 86400000
  assert.equal((await restarted.context(id, '')).document.parts[0].text, 'zajęcia 4')
  await restarted.configure(id, {})
  assert.equal(await restarted.context(id, ''), null)
})
test('read only selected notes, folder updates, access separation, no paths/URLs in messages', async (t) => {
  const { m, id, dir } = setup(t, { download: async () => 'Lekcja 5' })
  const folder = join(dir, 'polski')
  mkdirSync(folder)
  mkdirSync(join(folder, 'lekcje'))
  mkdirSync(join(folder, '.obsidian'))
  const file = join(folder, 'lekcje', '1.md')
  writeFileSync(file, 'Cześć')
  writeFileSync(join(dir, 'private.txt'), 'hidden')
  symlinkSync(join(dir, 'private.txt'), join(folder, 'other.txt'))
  writeFileSync(join(folder, '.obsidian', 'secret.md'), 'hidden')
  const p = await m.pick(id, 'folder', folder)
  assert.equal(p.count, 1)
  await assert.rejects(m.configure(randomUUID(), { folder: p.ticket }))
  await m.configure(id, { folder: p.ticket, link })
  assert.equal(await m.context(randomUUID(), ''), null)
  writeFileSync(file, 'Nowa treść')
  const src = await m.context(id, 'Nowa')
  assert.equal(src.obsidian[0].text, 'Nowa treść')
  const messages = attachSources(
    [
      { role: 'developer', content: 'tutor' },
      { role: 'user', content: 'ok' },
    ],
    src,
  )
  assert.equal(messages.at(-1).content, 'ok')
  const raw = JSON.stringify(messages)
  assert.match(raw, /Lekcja 5/)
  assert.doesNotMatch(raw, /hidden|docs.google|forma-materials-/)
  unlinkSync(file)
  assert.deepEqual((await m.context(id, '')).obsidian, [])
})
test('Google export: only allowed destinations, no cookies, no sign-in page as course text', async () => {
  let hits = 0
  assert.equal(
    await loadURL(link, async (url, o) => {
      hits++
      assert.equal(o.credentials, 'omit')
      assert.match(url.href, /export\?format=txt$/)
      return new Response('łatwy')
    }),
    'łatwy',
  )
  await assert.rejects(
    loadURL('https://unrelated.example/file/d/123456789012', async () => {
      hits++
    }),
  )
  await assert.rejects(
    loadURL(link, async () => {
      hits++
      return Response.redirect('https://accounts.google.com')
    }),
    /без входа/,
  )
  assert.equal(hits, 2)
  await assert.rejects(
    loadURL(link, async () => new Response('<!DOCTYPE html>Sign in')),
    /без входа/,
  )
  await assert.rejects(
    loadURL(link, async () => new Response('')),
    /пуст/,
  )
})
test(
  'a linked Word document loads the Polish text and refreshes without reselection',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    let now = 42
    const { m, id, dir } = setup(t, { now: () => now })
    const file = join(dir, 'lesson.docx')
    const write = (text) =>
      writeFileSync(
        file,
        execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-format', 'txt', '-stdin', '-stdout'], {
          input: text,
        }),
      )
    write('język')
    const p = await m.pick(id, 'file', file)
    await m.configure(id, { file: p.ticket })
    write('Dziękuję')
    assert.equal((await m.context(id, '')).document.parts[0].text, 'język')
    now += week
    assert.equal((await m.context(id, '')).document.parts[0].text, 'Dziękuję')
  },
)
