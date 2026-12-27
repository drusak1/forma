const { test } = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { randomUUID: uid, createHash } = require('node:crypto'),
  { store } = require('../desktop/storage.cjs'),
  { portable } = require('../desktop/portable.cjs'),
  { exportNotes } = require('../desktop/journal.cjs')
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-091-'))),
    db = store(':memory:'),
    s = { id: uid(), name: 'Учёба', source: '', goal: '', note: '', rule: '', plans: [] },
    p = {
      version: 1,
      subjects: [s],
      chats: [],
      due: [],
      entries: [],
      rule: '',
      journal: { days: { '2026-01-02': { text: 'PRIVATE-HEALTH', oura: { hrv: 124 } } } },
    }
  db.set('personal', p)
  db.set('folder', root)
  t.after(() => {
    db.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  return { root, db, p, s }
}
test('personal-only checkpoints and clearing last pending review without deleting user text', (t) => {
  const { root, db, p } = fixture(t)
  p.subjects = []
  db.set('personal', p)
  portable(db).checkpoint(true)
  a.equal(db.get('versions')?.length, 1)
  p.due = [{ date: '2026-01-02', title: 'old' }]
  exportNotes(root, p)
  p.due = []
  exportNotes(root, p)
  a.doesNotMatch(fs.readFileSync(path.join(root, 'Повторение/Очередь.md'), 'utf8'), /old/)
})
test('retained version keeps the PDF without granting current access after deletion', async (t) => {
  const { root, db, p } = fixture(t),
    books = require('../desktop/reader-books.cjs').readerBooks(root, db),
    backup = portable(db)
  t.after(() => books.dispose())
  const bytes = Buffer.from('%PDF-1.6\n' + 'dummy'.repeat(100) + '\n%%EOF'),
    hash = createHash('sha256').update(bytes).digest('hex'),
    dest = path.join(root, 'reader-books', hash + '.pdf')
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, bytes)
  p.readerBooks = [
    {
      id: uid(),
      title: 'Fixture',
      authors: 'A',
      pdf: true,
      pdfHash: hash,
      index: 0,
      read: [],
      history: [],
      sections: [{ page: 1, text: '' }],
    },
  ]
  db.set('personal', p)
  backup.checkpoint(true)
  const v = db.get('versions')[0]
  delete p.readerBooks
  db.set('personal', p)
  await books.handle({ op: 'remove', hash })
  a(!fs.existsSync(dest))
  a(!(await books.handle({ op: 'open', hash })).bookRange)
  a(backup.handle('recover', v).restored)
  a((await books.handle({ op: 'open', hash })).bookRange)
})
test('private sources blocked at selection and on legacy cached reads', async (t) => {
  const { root, db, p, s } = fixture(t)
  exportNotes(root, p)
  const m = require('../desktop/materials.cjs').materials(db)
  t.after(() => m.index.close())
  const dir = path.join(root, 'Дневник'),
    file = path.join(dir, '2026-01-02.md')
  await a.rejects(m.pick(s.id, 'folder', dir))
  await a.rejects(m.pick(s.id, 'file', file))
  db.set('materials:' + s.id, { folder: dir, file, text: 'PRIVATE-HEALTH', at: Date.now() })
  a.doesNotMatch(
    JSON.stringify(await m.context(s.id, 'PRIVATE-HEALTH HRV', { subject: s, plan: true })),
    /124 мс|PRIVATE-HEALTH/,
  )
})
test('new workspace defaults to personal; transfer carries no paths, permissions or login and refuses invalid or changed data', async (t) => {
  const { root, db, p, s } = fixture(t),
    x = require('../desktop/transfer.cjs'),
    { workspace } = require('../desktop/workspace.cjs'),
    { key, fileItem } = require('../desktop/lesson-files.cjs'),
    { homeworkFiles } = require('../desktop/homework.cjs'),
    { library } = require('../desktop/retrieval.cjs'),
    index = library(),
    base = path.join(root, 'clean'),
    source = path.join(root, 'course.md'),
    target = store(':memory:')
  t.after(() => {
    index.close()
    target.close()
  })
  fs.mkdirSync(base)
  workspace(target, portable(target))
  a.equal(target.get('profile'), 'personal')
  target.set('workspace', 'local')
  fs.writeFileSync(source, 'Exercise 1')
  const step = uid(),
    home = homeworkFiles(db)
  s.steps = [{ id: step, title: 'Exercises', track: 'Track', done: false }]
  s.homework = [
    {
      id: uid(),
      text: 'Practice',
      source: 'teacher',
      done: false,
      created: 1,
      files: await home.pick([source]),
    },
  ]
  db.set('personal', p)
  home.register(p.subjects)
  db.set('grant', 'not-in-manifest')
  db.set(key(s.id, step), [await fileItem(source, 'practice')])
  const made = await x.create({ db, index, base: root }, root),
    folder = path.join(root, made.name),
    { sum } = await x.inspect(folder),
    ctx = { db: target, index, base }
  a.equal(made.home, 1)
  a.equal(made.lessons, 1)
  const text = fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')
  a(!text.includes(root) && !text.includes('not-in-manifest'))
  const blob = path.join(folder, createHash('sha256').update('Exercise 1').digest('hex'))
  fs.unlinkSync(blob)
  fs.symlinkSync(source, blob)
  await a.rejects(x.restore(ctx, folder, sum))
  a(x.clean(target))
  fs.unlinkSync(blob)
  fs.writeFileSync(blob, 'Changed')
  await a.rejects(x.restore(ctx, folder, sum))
  a(x.clean(target))
  fs.copyFileSync(source, blob)
  fs.unlinkSync(source)
  await a.rejects(x.restore(ctx, folder, 'stale'))
  await x.restore(ctx, folder, sum)
  a.deepEqual(target.get('personal'), p)
  a.equal(target.get('grant'), null)
  const record = await homeworkFiles(target).resolve(s.id, s.homework[0].files[0].id)
  a.equal(fs.readFileSync(record.file, 'utf8'), 'Exercise 1')
  a.equal(target.get(key(s.id, step))[0].file, record.file)
  await a.rejects(x.restore(ctx, folder, sum))
})
test('nested private directories and cached lesson sources are excluded', async (t) => {
  const { root, db, p, s } = fixture(t),
    { notes } = require('../desktop/materials.cjs'),
    { readItem } = require('../desktop/lesson-files.cjs')
  const folder = path.join(root, 'Notes')
  fs.mkdirSync(folder)
  for (const n of ['Дневник', 'Oura', 'Планы', 'Вишлист', 'Ассистент', 'Семья', 'Финансы', 'Здоровье']) {
    const dir = path.join(folder, n)
    fs.mkdirSync(dir)
    const file = path.join(dir, 'source.md')
    fs.writeFileSync(file, 'private')
    await a.rejects(readItem({ file, text: 'private' }))
  }
  fs.writeFileSync(path.join(folder, 'normal.md'), 'normal')
  const { docs } = await notes(folder, root)
  a.deepEqual(
    docs.map((x) => x.text),
    ['normal'],
  )
})
test('archived article bytes are private until restored, expired archives are released', async (t) => {
  const { root, db, p } = fixture(t),
    pdf = require('../desktop/article-pdfs.cjs').articlePdfs(root, db),
    bytes = Buffer.from('%PDF-1.6'),
    { hash } = pdf.stage(bytes, 'Fixture').pdfFile
  await pdf.handle({ op: 'pdf-store', hash })
  const ref = { pdfHash: hash }
  p.looseArticles = [ref]
  db.set('undo', { personal: p })
  await pdf.handle({ op: 'pdf-remove', hash })
  const read = () => pdf.handle({ op: 'pdf-read', hash })
  a((await read()).error)
  db.set('personal', p)
  a.deepEqual((await read()).pdfBytes, bytes)
  delete p.looseArticles
  db.set('personal', p)
  await pdf.handle({ op: 'pdf-remove', hash })
  db.set('undo', null)
  require('../desktop/pdf-history.cjs').prune(db, root)
  a.equal(fs.readdirSync(path.join(root, 'pdf-history')).length, 0)
})
