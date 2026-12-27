const { test } = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { randomUUID } = require('node:crypto')
const { store } = require('../desktop/storage.cjs'),
  { delta, merge } = require('../desktop/profile-delta.mjs'),
  { reviewer } = require('../desktop/note-review.cjs'),
  { portable, snapshot, fingerprint, write, load } = require('../desktop/portable.cjs'),
  maps = require('../desktop/knowledge-export.cjs'),
  { exportNotes } = require('../desktop/journal.cjs')
const day = '2026-02-01',
  base = () => ({ version: 1, subjects: [], chats: [], entries: [], due: [], rule: '' })
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-notes-'))),
    db = store(':memory:')
  t.after(() => {
    backup.detach()
    db.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const p = {
    ...base(),
    subjects: ['A', 'B'].map((name) => ({
      name,
      goal: name,
      id: randomUUID(),
      plans: [],
      source: '',
      note: '',
      rule: '',
    })),
    journal: {
      days: { [day]: { text: 'Original', mood: 4, focus: 'Focus', vitality: 2, gratitude: 'Fine' } },
      goals: { 2026: 'My goal', '2026-Q1': 'Quarter' },
      strategy: { areas: { 2026: 'Study' }, notes: { '2026-Q1': 'January' } },
    },
  }
  db.set('personal', p)
  db.set('folder', root)
  db.set('profile', 'personal')
  db.set('workspace', 'folder')
  const key = write(root, fingerprint(root), snapshot(db))
  db.set('portable', { dir: root, key, auto: true })
  const warnings = [],
    backup = portable(db, (x) => warnings.push(x))
  const review = reviewer(db, backup)
  exportNotes(root, p, db)
  const file = path.join(root, 'Дневник', day + '.md')
  return { root, db, p, file, review, backup, warnings }
}
function replace(file, from, to) {
  const text = fs.readFileSync(file, 'utf8')
  a(text.includes(from))
  fs.writeFileSync(file, text.replace(from, to))
}
test('incremental saves handle prepend, moves, deletion, optional fields and reject invalid references', () => {
  const p = {
    ...base(),
    chats: [
      { id: 'a', draft: 'text' },
      { id: 'b', draft: 'old'.repeat(5000) },
    ],
    timer: { id: 'x' },
  }
  const next = {
    ...p,
    rule: 'edit',
    chats: [{ id: 'new' }, p.chats[1], { ...p.chats[0], draft: 'new' }],
    timer: undefined,
  }
  a(delta(p, next).length < 250)
  a.deepEqual(merge(p, delta(p, next)), JSON.parse(JSON.stringify(next)))
  a.throws(() => merge(p, '[["chats",[4],2]]'))
  a.throws(() => merge(p, '[["__proto__",{}]]'))
  a.throws(() => merge(p, '[["chats",[1],1]]'))
})
test('abrupt process exit: replay, transactional rollback, read isolation, compaction and replacement', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forma-edits-')),
    file = path.join(dir, 'db')
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const p = base(),
    d = store(file)
  d.set('personal', p)
  d.close()
  const next = { ...p, rule: 'recovered', journal: { days: { [day]: { text: 'saved' } } } }
  const child = require('node:child_process').spawnSync(process.execPath, [
    '-e',
    `const db=require(${JSON.stringify(require.resolve('../desktop/storage.cjs'))}).store(process.argv[1]); db.patch(process.argv[2],()=>{});process.exit(0)`,
    file,
    delta(p, next),
  ])
  a.equal(child.status, 0)
  const db = store(file)
  t.after(() => db.close())
  a.deepEqual(db.get('personal'), next)
  db.get('personal').journal.days[day].text = 'change'
  a.deepEqual(db.get('personal'), next)
  db.patch(delta(next, p), () => {})
  a.throws(() =>
    db.transaction(() => {
      db.set('personal', next)
      throw Error('rollback')
    }),
  )
  a.deepEqual(db.get('personal'), p)
  for (let i = 0; i < 131; i++) db.patch(JSON.stringify([['rule', String(i)]]), () => {})
  a.equal(db.get('personal').rule, '130')
  db.set('personal', next)
  a.deepEqual(db.get('personal'), next)
})
test('review: both edited, explicit field selection, unchanged ratings and portable round trip', (t) => {
  const { db, p, file, root, review, backup } = fixture(t)
  replace(file, 'Original', 'Obsidian\n    Second line')
  replace(file, 'Focus', 'Remote')
  p.journal.days[day].focus = 'Mac'
  db.set('personal', p)
  backup.flush()
  const { ticket, diff } = review.preview(day)
  a.equal(diff.find((x) => x.key === 'focus').both, true)
  a.equal(db.get('personal').journal.days[day].text, 'Original')
  const { written, journal } = review.commit({ ticket, keys: ['text'] })
  a(written)
  a.deepEqual(journal.days[day], { ...p.journal.days[day], text: 'Obsidian\nSecond line' })
  a.throws(() => review.commit({ ticket, keys: ['focus'] }))
  a.match(fs.readFileSync(file, 'utf8'), /Mac/)
  backup.flush()
  a.deepEqual(load(root, fingerprint(root)).value.personal.journal, journal)
  a.equal(exportNotes(root, db.get('personal')).written, 0)
})
test('review: stale preview, generated metadata change and symlink all rejected', (t) => {
  const { db, p, file, review } = fixture(t)
  replace(file, 'Original', 'External')
  let { ticket } = review.preview(day)
  replace(file, 'External', 'Modified')
  a.throws(() => review.commit({ ticket, keys: ['text'] }))
  ticket = review.preview(day).ticket
  p.journal.days[day].focus = 'Updated'
  db.set('personal', p)
  a.throws(() => review.commit({ ticket, keys: ['text'] }))
  replace(file, 'Настроение: 4', 'Настроение: 2')
  a.throws(() => review.preview(day))
  fs.renameSync(file, file + '.bak')
  fs.symlinkSync(file + '.bak', file)
  a.throws(() => review.preview(day))
  a.deepEqual(db.get('personal'), p)
})
test('review: annual map and quarter notes; no silent change of AI-shared goals', (t) => {
  const { db, root, review } = fixture(t),
    annual = path.join(root, 'Планы', '2026', 'Карта года.md'),
    q = path.join(root, 'Планы', '2026', 'Q1', 'План.md')
  replace(annual, 'Study', 'Learning')
  replace(q, 'January', 'February')
  for (const [id, key] of [
    ['2026', 'areas'],
    ['2026-Q1', 'notes'],
  ])
    a(review.commit({ ticket: review.preview(id).ticket, keys: [key] }).written)
  const p = db.get('personal')
  a.equal(p.journal.strategy.areas['2026'], 'Learning')
  a.equal(p.journal.strategy.notes['2026-Q1'], 'February')
  p.journal.strategy.shareYear = { 2026: true }
  db.set('personal', p)
  replace(annual, 'My goal', 'Sensitive')
  a.throws(() => review.preview('2026'), /shared/)
})
test('graph: opt in only for the chosen map, skip manual edits, disable without deletion', (t) => {
  const { root, db, p, backup, warnings } = fixture(t),
    dir = path.join(root, 'Знания', 'Граф'),
    subject = p.subjects[0].id
  backup.flush()
  a(!fs.existsSync(dir))
  maps.configure(db, subject, true)
  a.deepEqual(maps.scopes(db), [subject])
  const file = path.join(
    dir,
    fs.readdirSync(dir).find((x) => x.endsWith('.canvas')),
  )
  a(!fs.existsSync(path.join(dir, 'Карта знаний.canvas')))
  p.journal.cards = [{ subject, id: randomUUID(), term: 'Term', definition: 'Definition', date: day }]
  db.set('personal', p)
  backup.flush()
  a.equal(JSON.parse(fs.readFileSync(file)).nodes.length, 2)
  fs.appendFileSync(file, ' ')
  p.journal.cards[0].term = 'New'
  db.set('personal', p)
  backup.flush()
  a(fs.readFileSync(file, 'utf8').endsWith(' '))
  a(warnings.some((x) => x.includes('Карта знаний')))
  maps.configure(db, subject, false)
  a.deepEqual(maps.scopes(db), [])
  a(fs.existsSync(file))
})
