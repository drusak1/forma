const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path'),
  { key } = require('../desktop/lesson-files.cjs'),
  { signature } = require('../desktop/books.cjs'),
  { lessonDz } = require('../desktop/lesson-dz.cjs'),
  { homeworkFiles } = require('../desktop/homework.cjs')
test('lesson tasks: split ranges, shared sheets, no solution, stale file, duplicate or wrong subject', async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'dz-test-')))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'Problems1.pdf')
  await fs.writeFile(file, '%PDF-1.6')
  const stamp = await signature(file),
    db = new Map(),
    home = homeworkFiles(db),
    run = lessonDz(db, home),
    s = { id: 's', steps: [1, 2, 3].map((i) => ({ id: 'step' + i, title: 'Lesson ' + i })) }
  db.set('personal', { subjects: [s] })
  for (const [i, step] of s.steps.entries()) {
    const sheet = {
      role: 'practice',
      name: 'Problems1.pdf · ' + (i === 0 ? '1–18' : '19–28'),
      id: 'f' + i,
      file,
      stamp,
    }
    db.set(key('s', step.id), [
      sheet,
      { ...sheet, name: 'solutions.pdf', id: 'bad' },
      { ...sheet, role: 'solution', id: 'bad2' },
      { ...sheet, role: 'theory', file: path.join(dir, 'Lecture1.pdf'), name: 'Lecture1.pdf' },
    ])
  }
  const list = () => run({ op: 'list', subject: 's' }),
    get = (groups) => run({ op: 'prepare', subject: 's', groups })
  const rows = (await list()).lessonTasks
  assert.equal(rows.length, 2)
  assert.equal(rows[1].links.length, 2)
  assert(!JSON.stringify(rows).includes(dir))
  assert.equal(rows[0].links[0].theory, 'Lecture1.pdf')
  assert((await get([['bad']])).error)
  assert((await get([['bad2']])).error)
  assert((await get([['f0', 'f1']])).error)
  const refs = (await get([['f1', 'f2']])).homeworkFiles
  assert.equal(refs.length, 1)
  s.homework = [{ files: refs, lessonIds: ['step2', 'step3'], done: true }]
  home.register([s])
  assert.equal((await home.resolve('s', refs[0].id)).file, file)
  assert((await get([['f1']])).error)
  assert((await list()).lessonTasks[1].links.every((t) => t.assigned))
  await fs.appendFile(file, 'changed')
  assert((await get([['f0']])).error)
  assert.equal((await list()).lessonTasks[0].links[0].available, false)
  assert((await run({ op: 'list', subject: 'other' })).error)
})
test('selected lesson text, overlapping worksheets, reassignments and metadata changes', async (t) => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'worksheet-test-')))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'Practice.txt')
  await fs.writeFile(file, '1. alpha\n2. beta')
  const db = new Map(),
    home = homeworkFiles(db),
    run = lessonDz(db, home),
    s = { id: 's', steps: [{ id: 'one' }, { id: 'two' }] }
  db.set('personal', { subjects: [s] })
  for (const x of s.steps) db.set(key('s', x.id), [{ id: x.id, role: 'practice', file, name: x.id }])
  const list = () => run({ op: 'list', subject: s.id }),
    prep = (groups) => run({ op: 'prepare', subject: s.id, groups })
  await list()
  assert.match((await prep([['one'], ['two']])).error, /пересекаются/)
  const r = await prep([['one']])
  assert.deepEqual(
    r.sheets[0].tasks.map((t) => t.n),
    [1, 2],
  )
  const id = r.homeworkFiles[0].id
  s.homework = [{ files: r.homeworkFiles, lessonIds: ['two'] }]
  home.register([s])
  assert((await list()).lessonTasks[0].links[0].assigned)
  const reg = db.get('homework-file:' + id)
  reg.stamp = reg.stamp.replace(/:[^:]+$/, ':1')
  assert.equal((await home.resolve('s', id)).file, file)
  reg.sha256 = 'not the same bytes'
  await assert.rejects(home.resolve('s', id), /изменился/)
})
