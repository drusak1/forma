const test = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { randomUUID } = require('node:crypto')
const { store } = require('../desktop/storage.cjs'),
  { agentVault } = require('../desktop/agent-vault.cjs'),
  { commit } = require('../desktop/agent-commit.cjs'),
  { homeworkFiles } = require('../desktop/homework.cjs')
test('vault scoped access, text search, no symlinks, invalidating stale staged links, atomic rollback', async (t) => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'operator-'))),
    folder = path.join(base, 'Vault'),
    out = path.join(base, 'outside.md')
  fs.mkdirSync(folder)
  const db = store(path.join(base, 'forma.sqlite'))
  t.after(() => {
    db.close()
    fs.rmSync(base, { recursive: true, force: true })
  })
  const h = homeworkFiles(db),
    v = agentVault(db, h, path.join(base, 'app')),
    run = (op, args = {}) => v.run({ op, ...args }, async () => folder)
  fs.writeFileSync(out, 'secret')
  fs.symlinkSync(out, path.join(folder, 'external.md'))
  fs.writeFileSync(path.join(folder, '.hidden.md'), 'private')
  fs.mkdirSync(path.join(folder, 'A'))
  const file = path.join(folder, 'A', 'one.md')
  fs.writeFileSync(file, '1. train predictor\n2. test')
  fs.writeFileSync(path.join(folder, 'two.txt'), 'read')
  a((await run('search', { q: '' })).error)
  await run('pick')
  const scan = (await run('search', { q: '' })).found
  a.equal(scan.total, 2)
  a(!JSON.stringify(scan).includes(base))
  a.equal((await run('search', { q: 'train' })).found.total, 0)
  a.equal((await run('search', { q: 'train', content: true })).found.total, 1)
  a((await run('read', { id: out })).error)
  const subject = randomUUID(),
    step = randomUUID(),
    profile = {
      version: 1,
      subjects: [
        {
          id: subject,
          name: 'ML',
          plans: [],
          source: '',
          goal: 'Learn',
          note: '',
          rule: '',
          steps: [{ id: step, title: 'Fit', track: 'ML', done: false }],
        },
      ],
      entries: [],
      chats: [],
      due: [],
      rule: '',
    }
  db.set('personal', profile)
  const res = await run('stage', {
    items: scan.files.map((f) => ({ id: f.id, subject, step, role: 'theory' })),
  })
  a(res.ticket)
  fs.appendFileSync(path.join(folder, 'two.txt'), 'change')
  a.throws(() => commit(db, v, h, profile, profile, res.ticket))
  a(!db.get(`lesson-files:${subject}:${step}`))
  a.deepEqual(db.get('personal'), profile)
  await run('forget')
  a((await run('read', { id: scan.files[0].id })).error)
})

test('paired vault: local opt-in, exact nested scope, separate fresh chat IDs and revocation', async (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'paired-'))),
    vault = path.join(root, 'Vault'),
    workspace = path.join(vault, 'Form'),
    base = path.join(root, 'App'),
    storeFile = path.join(root, 'local.sqlite')
  let db = store(storeFile),
    agent = agentVault(db, {}, base)
  t.after(() => {
    db.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const run = (op, args = {}) =>
    agent.run({ op, ...args }, () => {
      throw Error('no picker')
    })
  for (const [k, v] of Object.entries({
    workspace: 'folder',
    folder: workspace,
    portable: { dir: workspace, auto: true },
    profile: 'personal',
  }))
    db.set(k, v)
  for (const name of [
    'Form',
    '📚 Книги/ML',
    'Курсы/HTML',
    'Курсы/ML Archive',
    'Личное/ML',
    'Финансы/ML',
    'Дневник/ML',
    'Семья/ML',
    '.hidden/ML',
  ]) {
    const d = path.join(vault, name)
    fs.mkdirSync(d, { recursive: true })
    fs.writeFileSync(path.join(d, 'summary.md'), name + ' QWERTY')
  }
  fs.writeFileSync(path.join(root, 'elsewhere.md'), 'outside')
  fs.symlinkSync(path.join(root, 'elsewhere.md'), path.join(vault, '📚 Книги/ML', 'external.md'))
  a(!(await run('resume')).vault)
  fs.mkdirSync(path.join(vault, '.obsidian'))
  const { key, enabled } = (await run('resume')).vault
  a(!enabled)
  a((await run('search', { q: 'summary' })).error)
  a((await run('connect', { key: 'bad' })).error)
  a((await run('connect', { key })).vault.enabled)
  a((await run('search', { q: '' })).error)
  a((await run('search', { q: 'summary', within: '../etc' })).error)
  const query = { q: 'QWERTY', within: 'ml', content: true },
    scan = (await run('search', query)).found
  a.deepEqual(
    scan.files.map((v) => v.name),
    ['📚 Книги/ML/summary.md'],
  )
  a.equal((await run('search', { q: 'summary' })).found.total, 3)
  const id = scan.files[0].id
  a((await run('read', { id })).value.includes('QWERTY'))
  for (const op of ['catalog', 'copy', 'stage']) a.match((await run(op, { id })).error, /отдельно/)
  await run('forget')
  a((await run('read', { id })).error)
  db.close()
  db = store(storeFile)
  agent = agentVault(db, {}, base)
  a((await run('resume')).vault.enabled)
  a((await run('read', { id })).error)
  a.equal((await run('search', { q: '', within: 'Книги/ML' })).found.total, 1)
  db.set('profile', 'demo')
  a((await run('search', query)).error)
  a(!(await run('resume')).vault)
  db.set('profile', 'personal')
  a((await run('resume')).vault.enabled)
  const old = (await run('search', query)).found.files[0].id
  await run('disconnect')
  a((await run('read', { id: old })).error)
  a(!(await run('resume')).vault.enabled)
  await run('connect', { key })
  fs.renameSync(path.join(vault, '.obsidian'), path.join(vault, '.old'))
  fs.mkdirSync(path.join(vault, '.obsidian'))
  a((await run('search', query)).error)
  a(!(await run('resume')).vault.enabled)
})
