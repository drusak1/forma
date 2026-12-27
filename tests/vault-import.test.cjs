const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { randomUUID: uid } = require('node:crypto')
const { store } = require('../desktop/storage.cjs'),
  { obsidianImport } = require('../desktop/obsidian-import.cjs'),
  { lessonFiles, key } = require('../desktop/lesson-files.cjs')
function fixture(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-obsidian-'))),
    file = (name) => path.join(dir, name),
    db = store(':memory:'),
    id = uid(),
    step = uid(),
    other = uid()
  const s = {
    id,
    steps: [
      { id: step, title: 'Graph' },
      { id: other, title: 'Tree' },
    ],
  }
  db.set('personal', { subjects: [s, { id: other, steps: s.steps }] })
  db.set('profile', 'personal')
  db.set('materials:' + id, { folder: dir, link: 'external' })
  const importer = obsidianImport(db),
    run = (data) => importer.handle({ id, ...data }, () => dir),
    scan = async () => (await run({ op: 'obsidian-scan', connected: true })).vaultScan
  const save = (token, items) => run({ op: 'obsidian-apply', token, items })
  t.after(() => {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  return { id, s, step, other, db, dir, file, run, scan, save }
}
test('batch attaches by approved subject and role only; references remain live and duplicates do not overwrite', async (t) => {
  const { id, s, step, other, db, dir, file, run, scan, save } = fixture(t)
  for (const name of ['Theory.md', 'Practice.txt', 'Answer.md', 'Other.md', '.private.md', 'Forma.md'])
    fs.writeFileSync(file(name), name)
  fs.mkdirSync(file('.obsidian'))
  fs.writeFileSync(file('.obsidian/settings.md'), 'ignore')
  fs.symlinkSync(file('Theory.md'), file('copy.md'))
  fs.writeFileSync(file('large.pdf'), '')
  fs.truncateSync(file('large.pdf'), 21 * 1024 * 1024)
  const data = await scan()
  assert.equal(data.rows.length, 4)
  assert.equal(data.skipped, 1)
  assert.ok(!JSON.stringify(data).includes(dir))
  assert.equal(db.get(key(id, step)), null)
  const items = data.rows.map((r) => ({
    token: r.token,
    step: r.name === 'Other.md' ? other : step,
    role: r.name === 'Answer.md' ? 'solution' : r.name === 'Practice.txt' ? 'practice' : 'theory',
  }))
  const op = 'obsidian-preview'
  assert.equal((await run({ op, token: data.token, item: data.rows[0].token })).value, data.rows[0].name)
  await assert.rejects(run({ id: other, op, token: data.token, item: data.rows[0].token }))
  await assert.rejects(run({ op, token: data.token, item: file('Theory.md') }))
  assert.deepEqual((await save(data.token, items)).vaultResult, { added: 4, topics: 2, duplicates: 0 })
  await assert.rejects(save(data.token, items))
  const chat = { subject: id, stepId: step, messages: [{ role: 'user', content: 'question' }] },
    lessons = lessonFiles(db)
  const read = async (role) => (await lessons.forChat(id, s, chat, {}, role)).map((r) => r.text)
  assert.deepEqual(await read('theory'), ['Theory.md'])
  assert.deepEqual(await read('practice'), ['Practice.txt'])
  await assert.rejects(read('solution'), /попытку/)
  fs.writeFileSync(file('Theory.md'), '---\nprivate: true\n---\nChanged')
  assert.deepEqual(await read('theory'), ['Changed'])
  const again = await scan(),
    row = again.rows.find((x) => x.name === 'Answer.md')
  assert.equal(row.attached[step], 'solution')
  assert.equal(
    (await save(again.token, [{ token: row.token, step, role: 'theory' }])).vaultResult.duplicates,
    1,
  )
  assert.deepEqual(await read('theory'), ['Changed'])
  assert.equal(db.get('materials:' + id).link, 'external')
})
test('a stale scan, removed topic, demo profile, or exceeded limit causes no partial writes', async (t) => {
  const { db, s, id, step, other, file, scan, save } = fixture(t)
  fs.writeFileSync(file('a.md'), 'text')
  fs.writeFileSync(file('b.md'), 'text')
  const rows = (d) => d.rows.map((v, i) => ({ token: v.token, step: i ? other : step, role: 'theory' }))
  let d = await scan()
  fs.writeFileSync(file('b.md'), 'changed')
  await assert.rejects(save(d.token, rows(d)), /изменился/)
  assert.equal(db.get(key(id, step)), null)
  d = await scan()
  db.set(key(id, other), Array(16).fill({ role: 'theory', text: 'existing' }))
  await assert.rejects(save(d.token, rows(d)), /16/)
  assert.equal(db.get(key(id, step)), null)
  db.set('personal', { subjects: [{ ...s, steps: s.steps.slice(0, 1) }] })
  await assert.rejects(save(d.token, rows(d)))
  db.set('profile', 'demo')
  await assert.rejects(scan())
  assert.equal(db.get(key(id, step)), null)
})
test('practice neighbours are limited to verified direct practice folders', async (t) => {
  const { db, id, step, file, run } = fixture(t),
    { signature } = require('../desktop/books.cjs')
  const first = file('problems_1.pdf')
  for (const name of [
    'problems_1.pdf',
    'problems_2.pdf',
    'problems_2_solutions.pdf',
    'Lecture 2.pdf',
    'Private_3.pdf',
  ])
    fs.writeFileSync(file(name), '%PDF')
  fs.mkdirSync(file('nested'))
  fs.writeFileSync(file('nested/problems_3.pdf'), '%PDF')
  fs.symlinkSync(file('Private_3.pdf'), file('problems_4.pdf'))
  const invoke = async () => (await run({ op: 'obsidian-nearby' })).vaultScan.rows
  assert.deepEqual(await invoke(), [])
  db.set(key(id, step), [{ id: uid(), file: first, role: 'practice', stamp: await signature(first) }])
  const names = (await invoke()).map((v) => path.basename(v.name)).sort()
  assert.deepEqual(names, ['Lecture 2.pdf', 'problems_1.pdf', 'problems_2.pdf'])
  fs.appendFileSync(first, 'changed')
  assert.deepEqual(await invoke(), [])
})
