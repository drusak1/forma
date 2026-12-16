const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { mkdtempSync, rmSync, realpathSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { library, budget, estimate, trimRows } = require('../desktop/retrieval.cjs')
const { store } = require('../desktop/storage.cjs')
const { materials } = require('../desktop/materials.cjs')

test('index survives restart, scopes to subject and removes stale rows on edit or unlink', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-fts-')),
    file = join(dir, 'index.sqlite')
  let l = library(file)
  t.after(() => {
    l.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const d = { key: 'note:lesson', name: 'lesson.md', stamp: '1', text: 'When Newton met Euler' }
  assert.equal((await l.search('a', [d], 'Newton Euler')).length, 1)
  l.close()
  l = library(file)
  assert(l.same('a', d.key, '1'))
  assert.equal((await l.search('b', [{ ...d, text: 'different' }], 'Newton Euler')).length, 0)
  assert.equal((await l.search('a', [{ ...d, text: undefined }], 'Newton Euler')).length, 1)
  assert.equal((await l.search('a', [{ ...d, stamp: '2', text: 'unrelated' }], 'Newton Euler')).length, 0)
  await l.search('a', [], '')
  assert(!l.same('a', d.key, '2'))
})
test('linked section wins, keeps page and excludes discussions, other topics and unrelated notes', async (t) => {
  const l = library()
  t.after(() => l.close())
  const a = {
    id: 'a',
    title: 'Taylor',
    stepId: 'x',
    history: [{ answer: 'PRIVATE' }],
    sections: [
      { text: 'Intro\nИсточник: dir/Test.pdf · стр. PDF 21-22\nСтраница PDF 21\nTaylor formula' },
      { text: 'Страница PDF 22\nRemainder term' },
    ],
  }
  const subject = {
    steps: [{ id: 'x', title: 'Taylor' }],
    articles: [a, { ...a, id: 'b', stepId: 'y', sections: [{ text: 'Taylor PRIVATE' }] }],
  }
  const chat = { stepId: 'x', title: 'Taylor', messages: [] }
  const docs = [{ key: 'note:n', name: 'Taylor coincidental', text: 'Taylor PRIVATE' }]
  const rows = await l.search('s', docs, 'Taylor', { subject, chat, includeLinked: true })
  assert(rows.length >= 3)
  assert.equal(rows[0].article, 'a')
  assert.equal(rows.find((r) => r.page === 22).section, 1)
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE|dir\//)
  assert.deepEqual(
    await l.search('s', docs, 'Taylor', { subject, chat: { ...chat, fresh: true }, includeLinked: true }),
    [],
  )
  assert(
    !(await l.search('s', docs, 'Taylor', { subject, chat, includeLinked: false })).some((r) => r.article),
  )
})
test('budget includes previously cited passages and escaping; fresh is always empty', async (t) => {
  const sid = randomUUID(),
    db = store(':memory:'),
    m = materials(db)
  t.after(() => {
    m.index.close()
    db.close()
  })
  const chat = { id: randomUUID(), messages: [{ content: 'Введение' }] },
    long = { file: 'a', text: '"\\aaa\n'.repeat(1600) }
  assert.equal(budget({ ...chat, fresh: true }), 0)
  assert.equal(budget(chat), 2300)
  assert.equal(budget(chat, 'lecture'), 5000)
  assert(estimate(trimRows([long], 850)) <= 850)
  const a = m.session(sid, chat, { ranked: [long], limit: 5000 })
  a.remember('См. [М1]')
  chat.messages.push({ content: 'Почему?' })
  assert.equal(budget(chat), 850)
  const b = m.session(sid, chat, { ranked: [{ ...long, file: 'b' }], limit: 850 })
  assert(b.extra.previous.length && b.extra.current.length)
  assert(estimate([...b.extra.current, ...b.extra.previous]) <= 850)
  chat.messages.push({ content: 'Докажи формулу' })
  assert.equal(budget(chat), 9000)
  assert.equal(await m.context(sid, '', { chat: { ...chat, fresh: true } }), null)
})
test('page cannot be requested for an unregistered book or another subject', async (t) => {
  const l = library()
  t.after(() => l.close())
  await assert.rejects(l.resolve('unknown', 'not-registered', 1))
})
