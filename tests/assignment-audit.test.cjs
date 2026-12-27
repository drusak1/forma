const test = require('node:test'),
  a = require('node:assert/strict'),
  { assignmentAudit } = require('../desktop/assignment-audit.cjs'),
  { key } = require('../desktop/lesson-files.cjs')
test('duplicate numbers require the same registered source, not a lesson or a shared basename', async () => {
  const s = { id: 's', steps: [{ id: 'p' }, { id: 'q' }, { id: 'r' }], homework: [] },
    db = new Map([['personal', { subjects: [s] }]])
  for (const [i, t] of ['p', 'p', 'q'].entries()) {
    const file = '/private/course' + i + '/sheet.pdf'
    db.set('homework-file:' + i, { subject: s.id, file, name: 'sheet.pdf' })
    s.homework.push({
      lessonIds: [t],
      files: [{ id: String(i), name: 'sheet.pdf' }],
      text: 'Задача 10\nЗадача 17 · §8',
    })
  }
  db.set(key('s', 'p'), [{ file: '/private/course2/sheet.pdf', role: 'practice' }])
  const r = await assignmentAudit(db, {}, 's')
  a.equal(r.sources.length, 3)
  a.deepEqual(r.empty, [3])
  a.ok(r.sources.every((t) => !t.duplicates.length))
  a.deepEqual(r.sources[0].assigned[0].lessons, [2])
  a(!JSON.stringify(r).includes('private'))
  s.homework.push({ ...s.homework[2], lessonIds: ['p'] })
  a.deepEqual((await assignmentAudit(db, {}, 's')).sources[0].duplicates, [10, 17])
})
