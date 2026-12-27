const { test } = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { exportNotes } = require('../desktop/journal.cjs'),
  { snapshot, write, load, fingerprint } = require('../desktop/portable.cjs'),
  { store } = require('../desktop/storage.cjs')
test('diary round trip, skip changed Markdown and reject symlinks', (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-diaries-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const db = store(':memory:')
  t.after(() => db.close())
  const d = {
    version: 1,
    subjects: [],
    chats: [],
    entries: [],
    rule: '',
    due: [],
    journal: { days: { '2026-12-21': { habit: 'mini', text: 'Текст дневника' } } },
  }
  db.set('personal', d)
  const v = snapshot(db)
  write(dir, fingerprint(dir), v)
  a.deepEqual(load(dir, fingerprint(dir)).value.personal, d)
  a.equal(exportNotes(dir, d).written, 1)
  const f = path.join(dir, 'Дневник', '2026-12-21.md')
  a.match(fs.readFileSync(f, 'utf8'), /^---\ndate: 2026-12-21\nhabit: mini/)
  a.equal(exportNotes(dir, d).written, 0)
  d.journal.days['2026-12-21'].text = 'new'
  a.equal(exportNotes(dir, d).written, 1)
  fs.appendFileSync(f, 'manual')
  a.equal(exportNotes(dir, d).conflicts.length, 1)
  a(fs.readFileSync(f, 'utf8').endsWith('manual'))
  fs.symlinkSync(dir, path.join(dir, 'Знания'))
  d.journal.cards = []
  a.equal(exportNotes(dir, d).conflicts.length, 2)
  a(!fs.existsSync(path.join(dir, 'Понятия.md')))
})
