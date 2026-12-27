const { test } = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { agentVault } = require('../desktop/agent-vault.cjs'),
  { store } = require('../desktop/storage.cjs'),
  { templates } = require('../desktop/diary-files.cjs')
const day = '2026-01-01'
async function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-life-'))),
    dir = path.join(root, 'Vault'),
    form = path.join(dir, 'Form'),
    db = store(':memory:')
  for (const name of ['Form', '.obsidian', 'Книги', 'Дневник'])
    fs.mkdirSync(path.join(dir, name), { recursive: true })
  const original = {
    version: 1,
    subjects: [],
    chats: [],
    entries: [],
    rule: '',
    due: [],
    journal: { days: { [day]: { text: 'PRIVATE_OLD' } }, goals: { 2027: 'PRIVATE_YEAR' } },
  }
  for (const [k, v] of Object.entries({
    workspace: 'folder',
    personal: original,
    profile: 'personal',
    folder: form,
    portable: { dir: form, auto: true },
  }))
    db.set(k, v)
  t.after(() => {
    db.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const agent = agentVault(db, {}, path.join(root, 'local')),
    run = (op, args = {}) => agent.run({ op, ...args }),
    draft = (...items) => run('personal-draft', { items }),
    publish = (ticket) => run('publish', { ticket }),
    query = (q) => run('context', { q })
  const { key } = (await run('resume')).vault
  a((await query('тест')).error)
  a((await run('connect', { key })).vault.enabled)
  return { root, form, dir, db, agent, run, original, draft, publish, query }
}
test('new chat reads approved facts and only matching sources; private folders, links and arbitrary paths cannot be pinned', async (t) => {
  const { root, form, dir, db, run, original, draft, publish, query } = await setup(t)
  const file = path.join(dir, 'Книги', 'Метод.md'),
    memory = path.join(form, 'Ассистент', 'Память.md')
  fs.writeFileSync(file, 'Алгоритм первого шага')
  const found = (await run('search', { q: 'Метод' })).found.files[0]
  a(found)
  const pin = { op: 'pin', topic: 'алгоритм, алго', id: found.id }
  a((await draft({ ...pin, id: file })).error)
  const r = await draft(pin)
  a(!fs.existsSync(memory))
  a(r.draft.fileOnly)
  a((await publish(r.draft.ticket)).published)
  a((await publish(r.draft.ticket)).error)
  for (const topic of ['всегда', 'привыч']) {
    const result = await draft({ op: 'remember', topic, text: 'Факт ' + topic })
    a((await publish(result.draft.ticket)).published)
  }
  await run('forget')
  a((await query('алго')).error)
  a.equal((await run('resume')).vault.memories, 3)
  const ctx = (await query('Мои алгоритмы')).context
  a.equal(ctx.notes.length, 1)
  a.equal(ctx.notes[0].text, 'Алгоритм первого шага')
  a.deepEqual(ctx.facts, ['Факт всегда'])
  a(!JSON.stringify(ctx).includes(root))
  a(!JSON.stringify(ctx).includes('PRIVATE_'))
  const other = (await query('Как выстроить привычки?')).context
  a.equal(other.notes.length, 0)
  a.equal(other.facts.length, 2)
  fs.writeFileSync(path.join(dir, 'Дневник', 'Итог.md'), 'SECRET')
  fs.appendFileSync(memory, '\n- [тест] Источник: Дневник/Итог.md\n- [тест] Источник: ../outside.md\n')
  a.equal((await query('тест')).context.notes.length, 0)
  fs.unlinkSync(file)
  fs.symlinkSync(path.join(dir, 'Дневник', 'Итог.md'), file)
  a.equal((await query('алго')).context.notes.length, 0)
  await run('disconnect')
  a((await query('привычки')).error)
  a.deepEqual(db.get('personal'), original)
})
test('approved journal and planning changes only: no extra fields, edits to other data, duplicates or overwrites', async (t) => {
  const { agent, db, draft, original, run } = await setup(t)
  const entry = { op: 'journal', field: 'text', day, text: 'Добавь строку' },
    idea = { op: 'idea', title: 'Прогулка' }
  a((await draft({ ...entry, field: 'other' })).error)
  a((await draft({ ...entry, day: '2200-01-01' })).error)
  const r = await draft(
    entry,
    idea,
    { op: 'journal', field: 'sleep', day, text: '7,5' },
    { op: 'planNote', period: '2027', text: 'Заметка' },
    { op: 'objective', period: '2027-Q1', kind: 'count', title: 'Пробежки', unit: 'раз', target: 4 },
    { op: 'wish', title: 'Билет', category: '', price: '40 zł', url: '', note: '' },
  )
  a(r.draft)
  a(!r.draft.summary.includes('PRIVATE_'))
  a.deepEqual(db.get('personal'), original)
  const next = { ...original, journal: r.draft.journal }
  a.throws(() => agent.commitPersonal(r.draft.ticket, original, { ...next, rule: 'injected' }))
  a.deepEqual(db.get('personal'), original)
  const repeat = await draft(entry)
  await run('forget')
  a.throws(() =>
    agent.commitPersonal(repeat.draft.ticket, original, { ...original, journal: repeat.draft.journal }),
  )
  const approved = await draft(entry, idea, { op: 'journal', field: 'sleep', day, text: '7,5' })
  agent.commitPersonal(approved.draft.ticket, original, { ...original, journal: approved.draft.journal })
  const j = db.get('personal').journal
  a.equal(j.days[day].text, 'PRIVATE_OLD\n\nДобавь строку')
  a.equal(j.days[day].sleep, 7.5)
  a.equal(j.goals[2027], 'PRIVATE_YEAR')
  a((await draft(idea)).error)
  a((await draft({ ...entry, field: 'sleep', text: '9' })).error)
  a((await draft({ ...entry, field: 'habit', text: 'mini' })).error)
})
test('habit variant writes only after approval and rejects stale note, link and duplicate', async (t) => {
  const { form, draft, publish, db, original } = await setup(t),
    habit = { op: 'habit', month: '', title: 'Гулять', cue: 'После обеда', minimum: 'Выйти', minutes: 15 },
    file = path.join(form, 'Привычки', 'Варианты.md')
  const r = await draft(habit)
  a(r.draft)
  a(!fs.existsSync(file))
  a((await publish(r.draft.ticket)).published)
  a.equal(templates(form).items.length, 1)
  a((await draft(habit)).error)
  const next = { ...habit, title: 'Шагать' }
  const proposal = await draft(next)
  fs.appendFileSync(file, '\nРучная правка')
  a((await publish(proposal.draft.ticket)).error)
  a(fs.readFileSync(file, 'utf8').endsWith('Ручная правка'))
  a((await draft({ ...next, title: 'Новая\n## Подмена' })).error)
  const current = await draft(next)
  db.set('profile', 'demo')
  a((await publish(current.draft.ticket)).error)
  db.set('profile', 'personal')
  fs.renameSync(file, file + '.backup')
  fs.symlinkSync(file + '.backup', file)
  a((await draft(next)).error)
  a.deepEqual(db.get('personal'), original)
})
test('explicit mood and energy require separate valid scores and cannot replace saved ratings', async (t) => {
  const { agent, original, draft, db } = await setup(t),
    m = { op: 'journal', field: 'mood', day, text: '4' },
    v = { ...m, field: 'vitality', text: '2' }
  a((await draft({ ...m, text: '0' })).error)
  const r = await draft(m, v)
  a.deepEqual(db.get('personal'), original)
  agent.commitPersonal(r.draft.ticket, original, { ...original, journal: r.draft.journal })
  a.equal(db.get('personal').journal.days[day].vitality, 2)
  a((await draft(m)).error)
})
