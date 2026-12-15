const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { randomUUID: uid, createHash } = require('node:crypto')
const { store } = require('../desktop/storage.cjs'),
  { portable } = require('../desktop/portable.cjs')
const day = '2026-12-15'
const empty = () => ({ version: 1, subjects: [], chats: [], entries: [], due: [], rule: '' })
function profile() {
  const subject = uid(),
    chat = uid(),
    stepId = uid()
  return {
    ...empty(),
    subjects: [
      {
        id: subject,
        name: 'ML',
        readings: [{ id: uid(), kind: 'summary', title: 'Тема', at: 1700000000000, body: 'Итог' }],
        source: 'Курс',
        rule: 'факты',
        goal: 'применять',
        note: 'Конспект',
        plans: [{ week: day, minutes: 30, days: 4 }],
        method: { goal: 'применять', text: 'Задачи' },
        steps: [
          { id: stepId, track: 'Раздел', title: 'Тема', done: true, partial: 50 },
          { id: uid(), track: 'Раздел', title: 'Второй этап', short: 'Этап 2', done: false, after: [stepId] },
        ],
      },
    ],
    chats: [
      {
        id: chat,
        subject,
        stepId,
        title: 'Тема',
        date: day,
        draft: 'Черновик',
        messages: [{ role: 'assistant', content: 'Ответ' }],
        summary: 'результат',
        progress: {
          plan: [
            { label: 'Теория', turn: 1 },
            { label: 'Код', turn: 3 },
          ],
          mode: 'practice',
          topic: 100,
          reason: 'Проверено',
        },
        auto: { prior: 50, marked: true },
        outcome: 2,
      },
    ],
    entries: [{ id: uid(), subject, date: day, type: 'Чтение', ms: 123, text: 'книга' }],
    due: [{ id: uid(), chat, subject, title: 'повтор', date: day, moves: 1, done: false, fresh: true }],
    rule: 'Глобальные правила',
  }
}
function setup(t, folder, personal = profile()) {
  if (!folder) {
    folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-')))
    t.after(() => fs.rmSync(folder, { force: true, recursive: true }))
  }
  const db = store(':memory:'),
    warnings = [],
    service = portable(db, (x) => warnings.push(x))
  db.set('personal', personal)
  db.set('folder', folder)
  db.set('model', 'test-model')
  for (const k of ['grant', 'client', 'demo', 'host']) db.set(k, 'SECRET-' + k)
  t.after(() => {
    service.detach()
    db.close()
  })
  const status = () => service.handle('status').backup
  const enable = () => service.handle('enable', status())
  return { db, folder, warnings, ...service, status, enable, file: (x) => path.join(folder, 'Forma.' + x) }
}
test('standalone SQLite restores all study fields on another Mac; credentials, demo, host and folder are local', (t) => {
  const a = setup(t)
  assert.ok(a.status().empty)
  assert.equal(fs.readdirSync(a.folder).length, 0)
  assert.ok(a.enable().backup.enabled)
  assert.deepEqual(fs.readdirSync(a.folder).sort(), ['Forma.json', 'Forma.md', 'Forma.sqlite'])
  for (const ext of ['md', 'sqlite', 'json']) {
    const body = fs.readFileSync(a.file(ext), 'utf8')
    assert.doesNotMatch(body, /SECRET-/)
    assert.ok(!body.includes(a.folder))
    assert.match(body, /Черновик/)
  }
  fs.unlinkSync(a.file('json'))
  fs.unlinkSync(a.file('md'))
  const b = setup(t, a.folder, empty())
  b.db.set('grant', 'OTHER')
  b.db.set('model', 'local')
  const preview = b.status()
  assert.equal(preview.source, 'SQLite')
  assert.equal(preview.canSave, false)
  assert.ok(b.enable().error)
  assert.ok(b.handle('restore', preview).restored)
  assert.deepEqual(b.db.get('personal'), a.db.get('personal'))
  assert.equal(b.db.get('model'), 'test-model')
  assert.equal(b.db.get('grant'), 'OTHER')
  assert.equal(b.status().enabled, false)
  assert.ok(b.handle('undo', { at: b.status().undo }).restored)
  assert.deepEqual(b.db.get('personal'), empty())
  assert.equal(b.db.get('model'), 'local')
})
test('portable JSON when SQLite unavailable and timer at last heartbeat, no double credit', (t) => {
  const a = setup(t),
    p = a.db.get('personal')
  p.timer = { id: uid(), start: 100, beat: 301, chat: p.chats[0].id }
  a.db.set('personal', p)
  a.enable()
  assert.deepEqual(a.db.get('personal'), p)
  fs.unlinkSync(a.file('sqlite'))
  assert.equal(a.status().source, 'JSON')
  assert.ok(a.handle('restore', a.status()).error)
  a.db.pause()
  assert.ok(a.handle('restore', a.status()).restored)
  a.db.pause()
  assert.equal(a.db.get('personal').entries[0].ms, 201)
  assert.equal(a.db.get('personal').entries.length, 2)
})
test('stale preview, edits, incomplete copy, symlinks and missing files cannot be overwritten', (t) => {
  const a = setup(t),
    existing = a.db.get('personal')
  a.enable()
  const preview = a.status()
  fs.writeFileSync(a.file('md'), 'edited')
  a.flush()
  assert.equal(a.warnings.length, 1)
  assert.equal(a.status().canSave, false)
  assert.ok(a.handle('restore', preview).error)
  assert.equal(fs.readFileSync(a.file('md'), 'utf8'), 'edited')
  assert.ok(a.handle('restore', a.status()).restored)
  assert.equal(a.status().canSave, false)
  fs.writeFileSync(a.file('sqlite'), 'broken')
  assert.ok(a.status().degraded)
  fs.writeFileSync(a.file('json'), 'bad')
  assert.ok(a.handle('status').error)
  assert.deepEqual(a.db.get('personal'), existing)
  fs.unlinkSync(a.file('sqlite'))
  fs.symlinkSync(__filename, a.file('sqlite'))
  assert.ok(a.handle('status').error)
})
test('divergent valid snapshots require explicit selection; validation checks references and unknown keys', (t) => {
  const a = setup(t),
    b = setup(t)
  a.enable()
  b.enable()
  fs.copyFileSync(b.file('json'), a.file('json'))
  assert.ok(a.handle('status').error)
  fs.unlinkSync(a.file('sqlite'))
  const value = JSON.parse(fs.readFileSync(a.file('json')))
  function invalid() {
    value.checksum = createHash('sha256').update(JSON.stringify(value.profile)).digest('hex')
    fs.writeFileSync(a.file('json'), JSON.stringify(value))
    assert.ok(a.handle('status').error)
  }
  value.profile.grant = 'bad'
  invalid()
  delete value.profile.grant
  value.profile.personal.chats[0].subject = uid()
  invalid()
})
test('flush on exit updates an owned copy, disable leaves it alone, rollback is atomic', (t) => {
  const a = setup(t)
  a.enable()
  const first = a.status()
  a.db.set('personal', empty())
  a.schedule()
  a.flush()
  assert.notEqual(first.key, a.status().key)
  assert.equal(a.status().chats, 0)
  a.handle('disable')
  a.db.set('personal', profile())
  a.flush()
  assert.equal(a.status().chats, 0)
  assert.throws(() =>
    a.db.transaction(() => {
      a.db.set('personal', empty())
      throw Error('write failed')
    }),
  )
  assert.equal(a.db.get('personal').chats.length, 1)
})
const { workspace } = require('../desktop/workspace.cjs')
test('workspace upgrade requests consent before creating files and respects local-only choice', (t) => {
  const a = setup(t)
  const w = workspace(a.db, a)
  w.boot()
  assert.ok(w.prompt.empty)
  w.finish()
  assert.deepEqual(fs.readdirSync(a.folder), [])
  w.handle('local')
  w.finish()
  assert.equal(a.db.get('folder'), null)
  assert.equal(a.db.get('personal').subjects.length, 1)
  assert.deepEqual(fs.readdirSync(a.folder), [])
  const reboot = workspace(a.db, a)
  reboot.boot()
  assert.equal(reboot.prompt, null)
})
test('workspace detects newer remote studies, unsaved local edits and concurrent divergence on boot', (t) => {
  const a = setup(t)
  const w = workspace(a.db, a)
  w.boot()
  assert.ok(w.handle('open', w.prompt.key).restored)
  const old = a.db.get('portable'),
    file = a.file('sqlite')
  const update = (rule) => {
    const p = a.db.get('personal')
    p.rule = rule
    a.db.set('personal', p)
  }
  update('local unsaved')
  w.boot()
  assert.equal(w.prompt, null)
  assert.match(fs.readFileSync(a.file('md'), 'utf8'), /local unsaved/)
  const before = a.db.get('personal'),
    base = a.db.get('portable')
  update('later on other machine')
  a.flush()
  a.db.set('personal', before)
  a.db.set('portable', { ...base, at: 1 })
  w.boot()
  assert.equal(w.prompt, null)
  assert.equal(a.db.get('personal').rule, 'later on other machine')
  assert.equal(a.db.get('undo').personal.rule, 'local unsaved')
  a.db.set('portable', old)
  update('concurrent')
  const snapshot = fs.readFileSync(file)
  w.boot()
  assert.match(w.prompt.message, /и здесь/)
  w.finish()
  assert.deepEqual(fs.readFileSync(file), snapshot)
  assert.equal(a.db.get('personal').rule, 'concurrent')
})
test('workspace refuses stale preview, missing directory and edited summary without discarding local profile', (t) => {
  const a = setup(t),
    w = workspace(a.db, a)
  w.boot()
  const before = a.db.get('personal')
  fs.writeFileSync(a.file('md'), 'other')
  assert.ok(w.handle('open', w.prompt.key).startup.error)
  assert.deepEqual(a.db.get('personal'), before)
  assert.equal(fs.readFileSync(a.file('md'), 'utf8'), 'other')
  fs.rmSync(a.folder, { recursive: true })
  assert.ok(w.handle('retry').startup.error)
})
test('workspace checks individual note files before loading; protects both sides of simultaneous edits', (t) => {
  const a = setup(t),
    w = workspace(a.db, a)
  w.boot()
  w.handle('open', w.prompt.key)
  const p = a.db.get('personal')
  const file = path.join(a.folder, 'Forma-' + p.subjects[0].id + '.md')
  assert.equal(fs.readFileSync(file, 'utf8'), 'Конспект')
  p.subjects[0].note = 'Mac'
  a.db.set('personal', p)
  fs.writeFileSync(file, 'Obsidian')
  w.boot()
  assert.ok(w.warning)
  assert.equal(a.db.get('personal').subjects[0].note, 'Mac')
  assert.equal(fs.readFileSync(file, 'utf8'), 'Obsidian')
})
