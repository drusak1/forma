const { test } = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { diaryFile, templates } = require('../desktop/diary-files.cjs'),
  { exportNotes } = require('../desktop/journal.cjs')
function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'diary-test-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
test('diary file states reflect actual exported note, not just selected workspace', (t) => {
  const root = setup(t),
    day = '2027-01-01',
    p = { subjects: [], entries: [], chats: [], due: [], journal: { days: {} } },
    check = () => diaryFile(root, p, day, true)
  a.equal(check().status, 'empty')
  p.journal.days[day] = { text: 'A' }
  a.equal(check().status, 'pending')
  a.equal(diaryFile(root, p, day, false).status, 'local')
  exportNotes(root, p)
  a.equal(check().status, 'synced')
  p.journal.days[day].text = 'B'
  a.equal(check().status, 'pending')
  exportNotes(root, p)
  const f = check().file
  fs.appendFileSync(f, 'external')
  a.equal(check().status, 'conflict')
  a(!check().file)
  a.throws(() => diaryFile(root, p, '../outside', true))
  fs.unlinkSync(f)
  fs.symlinkSync(path.join(root, 'unrelated.md'), f)
  a.throws(check)
})
test('habit options are local inert drafts from a single bounded non-linked file', (t) => {
  const root = setup(t),
    dir = path.join(root, 'Привычки'),
    file = path.join(dir, 'Варианты.md')
  a.equal(templates(root).exists, false)
  fs.mkdirSync(dir)
  const body =
    '# Варианты\n## Прогулка\nМесяц: 2027-01\nСигнал → действие: После обеда иду в парк\nМинимум: Выйти\nМинуты: 15\n'
  fs.writeFileSync(file, body + '## Другое\nМинуты: 0')
  const r = templates(root)
  a.equal(r.items.length, 1)
  a.equal(r.issues.length, 1)
  a.equal(r.items[0].minutes, 15)
  a.equal(r.items[0].month, '2027-01')
  fs.writeFileSync(file, 'x'.repeat(131073))
  a.throws(() => templates(root))
  fs.unlinkSync(file)
  fs.symlinkSync(path.join(root, 'x'), file)
  a.throws(() => templates(root))
})
