const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID: uid } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { key, readItem } = require('../desktop/lesson-files.cjs')
const { materials, attachSources } = require('../desktop/materials.cjs')
const { store } = require('../desktop/storage.cjs')
function fixture(t) {
  const db = store(':memory:'),
    id = uid(),
    step = uid(),
    other = uid()
  const subject = {
    id,
    steps: [
      { id: step, title: 'Current' },
      { id: other, title: 'Other' },
    ],
    source: 'UNRELATED',
  }
  const chat = { id: uid(), subject: id, stepId: step, messages: [{ role: 'user', content: 'hi' }] }
  db.set('personal', { subjects: [subject], chats: [chat] })
  const m = materials(db, {
    download: async () => {
      throw Error('offline')
    },
  })
  t.after(() => {
    m.index.close()
    db.close()
  })
  const send = async (selection) =>
    m.session(id, chat, await m.context(id, 'Current', { subject, chat, selection }))
  return { id, step, other, subject, chat, m, send, db }
}
test('lesson files: isolate theory, practice, solution keys and explicit book lookup across turns', async (t) => {
  const { id, step, other, subject, chat, m, send, db } = fixture(t)
  db.set(
    key(id, step),
    ['theory', 'practice', 'solution'].map((role) => ({
      id: uid(),
      role,
      name: role,
      text: 'PRIVATE_' + role,
    })),
  )
  db.set(key(id, other), [{ role: 'theory', text: 'OTHER' }])
  m.index.search = () => assert.fail('automatic subject search')
  m.index.searchBooks = () => [{ file: 'Book', text: 'BOOK' }]
  const first = await send()
  assert.deepEqual(
    first.extra.current.map((x) => x.text),
    ['PRIVATE_theory'],
  )
  first.remember('[М1]')
  await assert.rejects(send('solution'), /попытку/)
  chat.messages.push({ role: 'assistant', content: 'ok' }, { role: 'user', content: 'give problem' })
  for (const [role, text] of [
    ['practice', 'PRIVATE_practice'],
    ['solution', 'PRIVATE_solution'],
    ['books', 'BOOK'],
    ['theory', 'PRIVATE_theory'],
  ]) {
    const r = await send(role)
    assert.deepEqual(r.extra.previous, [])
    assert.deepEqual(
      r.extra.current.map((x) => x.text),
      [text],
    )
    assert(!JSON.stringify(attachSources([], r.extra)).includes('OTHER'))
    r.remember('[М1]')
    assert(!JSON.stringify(m.remembered(id, chat.id)).includes('PRIVATE_solution'))
    chat.messages.push({ role: 'assistant', content: 'next' }, { role: 'user', content: 'response' })
  }
  assert.equal(await m.context(id, '', { subject, chat: { ...chat, fresh: true }, selection: 'books' }), null)
  chat.stepId = uid()
  assert.deepEqual((await send()).extra.current, [])
})
test('material roles, live notes, rename and removal persist without touching original', async (t) => {
  const { id, step, subject, m, send, db } = fixture(t),
    dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'forma-files-')),
    f = path.join(dir, 'note.md')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(f, '---\ntag: not part of lesson\n---\nFirst')
  const manage = (op, patch) => m.lessons.manage({ op, id, step, role: 'theory', ...patch }, async () => f)
  const {
    handouts: [added],
  } = await manage('lesson-add')
  assert.equal(added.text, 'First')
  await assert.rejects(manage('lesson-add'), /уже/)
  fs.writeFileSync(f, 'Updated')
  subject.steps[0].title = 'Renamed'
  assert.equal((await send()).extra.current[0].text, 'Updated')
  const changed = await manage('lesson-role', { item: added.id, role: 'solution' })
  assert.equal(changed.handouts[0].text, undefined)
  assert.deepEqual((await send()).extra.current, [])
  await manage('lesson-remove', { item: added.id })
  assert.deepEqual(db.get(key(id, step)), [])
  assert.equal(fs.readFileSync(f, 'utf8'), 'Updated')
})
test('document clips follow edits but not ambiguous headings or a different document', async () => {
  const item = { clip: { start: 'Intro', end: 'End', link: 'test' } }
  const clip = (text, link = 'test') => readItem(item, { text, link })
  assert.equal((await clip('Before Intro text End After'))[0].text, 'Intro text End')
  assert.equal((await clip('New Before Intro revised End After'))[0].text, 'Intro revised End')
  await assert.rejects(clip('Intro text End Intro'), /границы/)
  await assert.rejects(clip('Intro text End', 'other'), /отключён/)
})
test('no automatic PDF page exports or unrelated article fallback', async (t) => {
  const { db, id, subject, step, other, send } = fixture(t)
  db.set('materials:' + id, { linked: true })
  subject.articles = [
    { stepId: step, id: uid(), sections: [{ text: 'Страница PDF 215\nbook' }] },
    { stepId: other, id: uid(), sections: [{ text: 'other' }] },
    { stepId: step, id: uid(), sections: [{ text: 'relevant' }] },
  ]
  assert.deepEqual(
    (await send()).extra.current.map((r) => r.text),
    ['relevant'],
  )
  db.set(key(id, step), [])
  assert.deepEqual((await send()).extra.current, [])
})
