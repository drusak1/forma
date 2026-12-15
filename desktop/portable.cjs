// A portable image is built from a whitelist, never from a copy of the live OAuth store.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { z } = require('zod')
const id = z.uuid(),
  text = z.string(),
  day = z.iso.date(),
  flag = z.boolean(),
  num = z.int().nonnegative(),
  stamp = num.max(253370764800000)
const step = z.strictObject({
  short: text.max(60).optional(),
  after: z.array(id).optional(),
  id,
  track: text,
  title: text,
  done: flag,
  partial: num.max(99).optional(),
})
const subject = z.strictObject({
  id,
  name: text,
  goal: text,
  rule: text,
  source: text,
  note: text,
  readings: z
    .array(
      z.strictObject({
        id,
        at: stamp,
        title: text.max(1000),
        kind: z.enum(['lesson', 'summary']),
        body: text.max(180000),
      }),
    )
    .optional(),
  kind: num.optional(),
  steps: z.array(step).optional(),
  file: z.strictObject({ base: text, at: stamp }).optional(),
  method: z.strictObject({ goal: text, text }).optional(),
  plans: z.array(z.strictObject({ week: day, minutes: num.max(1440), days: num.max(7) })),
})
const chat = z.strictObject({
  id,
  subject: id,
  title: text,
  date: day,
  draft: text,
  outcome: num.max(3).optional(),
  summary: text.optional(),
  fresh: flag.optional(),
  progress: z
    .strictObject({
      plan: z
        .array(z.strictObject({ label: text.max(120), turn: num }))
        .min(2)
        .max(6),
      topic: num.max(100),
      reason: text.max(300),
      mode: z.enum(['practice', 'diagnostic']),
    })
    .optional(),
  auto: z.strictObject({ prior: num.max(99), marked: flag, repeatId: id.optional() }).optional(),
  resumed: flag.optional(),
  stepId: id.optional(),
  reviewId: id.optional(),
  messages: z.array(
    z.strictObject({
      role: z.enum(['user', 'assistant']),
      content: text,
      at: stamp.optional(),
      task: text.max(160).optional(),
    }),
  ),
  taskGroups: z
    .array(z.strictObject({ name: text.max(160), turns: z.array(num).max(200) }))
    .max(30)
    .optional(),
})
const entry = z.strictObject({
  id,
  subject: id,
  chat: id.optional(),
  date: day,
  start: stamp.optional(),
  ms: num.max(31 * 86400000),
  type: text,
  text,
})
const due = z.strictObject({
  id,
  subject: id,
  chat: id,
  title: text,
  date: day,
  moves: num,
  done: flag,
  fresh: flag,
})
const schema = z.strictObject({
  format: z.literal('forma/1'),
  at: stamp,
  model: text.max(256),
  personal: z.strictObject({
    version: z.literal(1),
    subjects: z.array(subject),
    chats: z.array(chat),
    entries: z.array(entry),
    due: z.array(due),
    rule: text,
  }),
})
const hash = (data) => createHash('sha256').update(data).digest('hex')
const files = ['Forma.sqlite', 'Forma.json', 'Forma.md']
const max = 64 * 1024 * 1024
function validated(raw) {
  const value = schema.parse(raw),
    p = value.personal
  const subjects = new Set(p.subjects.map((s) => s.id)),
    chats = new Map(p.chats.map((c) => [c.id, c.subject]))
  for (const a of [p.subjects, p.chats, p.due, p.entries, ...p.subjects.map((s) => s.steps || [])])
    if (new Set(a.map((x) => x.id)).size !== a.length) throw Error('duplicate')
  for (const row of [...p.chats, ...p.entries, ...p.due])
    if (!subjects.has(row.subject) || (row.chat && chats.get(row.chat) !== row.subject))
      throw Error('unknown reference')
  return value
}
function snapshot(db) {
  const personal = db.get('personal'),
    t = personal.timer
  // A live interval is materialized at its last heartbeat, without touching the actual timer.
  if (t) {
    const c = personal.chats.find((x) => x.id === t.chat)
    if (t.beat > t.start)
      personal.entries.unshift({
        id: t.id,
        chat: c.id,
        subject: c.subject,
        date: c.date,
        start: t.start,
        ms: t.beat - t.start,
        type: 'Таймер',
        text: c.title,
      })
    delete personal.timer
  }
  return validated({ format: 'forma/1', at: Date.now(), model: db.get('model') || '', personal })
}
function markdown({ personal: p, at }) {
  const lines = [
    '# Forma · Учебный профиль',
    `Обновлено: ${new Date(at).toISOString()}. Сводка для чтения. Правки в неё не импортируются.`,
    '## Правила преподавателя',
  ]
  // Keep user and tutor content inert, including Obsidian embeds and fenced code.
  const block = (v) => {
    if (v)
      lines.push(
        String(v)
          .split(/\r\n?|\n/)
          .map((x) => '    ' + x)
          .join('\n'),
      )
  }
  const label = (v) => v.replace(/[^\p{L}\p{N} .,:!?()\-]/gu, ' ')
  block(p.rule)
  for (const s of p.subjects) {
    lines.push('## ' + label(s.name), '### Цель')
    block(s.goal)
    for (const [k, v] of [
      ['Правила', s.rule],
      ['Методика', s.method?.text],
      ['Материалы', s.source],
      ['Конспект', s.note],
    ])
      if (v) {
        lines.push('### ' + k)
        block(v)
      }
    for (const a of s.plans) lines.push(`${a.week} · ${a.minutes} мин × ${a.days} дн.`)
    if (s.steps?.length)
      lines.push(
        '### План',
        s.steps.map((x) => `- [${x.done ? 'x' : ' '}] ${label(x.track)} · ${label(x.title)}`).join('\n'),
      )
    for (const d of p.due.filter((x) => x.subject === s.id))
      lines.push(`Повтор ${d.date} · ${d.done ? 'готово' : 'запланирован'} · ${label(d.title)}`)
    for (const c of p.chats.filter((x) => x.subject === s.id)) {
      lines.push(`### ${c.date} · ${label(c.title)}`)
      for (const m of c.messages) {
        lines.push(m.role === 'user' ? '**Ученик**' : '**Преподаватель**')
        block(m.content)
      }
      if (c.draft) {
        lines.push('**Черновик**')
        block(c.draft)
      }
      if (c.outcome !== undefined)
        lines.push(['Не проверяли', 'Самостоятельно', 'С опорой', 'Смотрел решение'][c.outcome])
      block(c.summary)
    }
    const sessions = p.entries.filter((x) => x.subject === s.id)
    if (sessions.length)
      lines.push(
        '### Время',
        sessions
          .map((x) => `- ${x.date} · ${Math.round(x.ms / 60000)} мин · ${label(x.type)} · ${label(x.text)}`)
          .join('\n'),
      )
  }
  return lines.join('\n\n') + '\n'
}
function read(file) {
  let stat
  try {
    stat = fs.lstatSync(file)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > max) throw Error('unsafe or too large')
  return fs.readFileSync(file)
}
function fingerprint(dir) {
  if (!dir || fs.realpathSync(dir) !== dir || !fs.statSync(dir).isDirectory()) throw Error('dir')
  for (const suffix of ['-wal', '-shm', '-journal'])
    if (read(path.join(dir, files[0] + suffix))) throw Error('live db')
  const parts = files.map((name) => {
    const b = read(path.join(dir, name))
    return b ? hash(b) : null
  })
  return { parts, key: hash(JSON.stringify(parts)), empty: parts.every((x) => !x) }
}
function decode(body, sum) {
  if (typeof body !== 'string' || hash(body) !== sum) throw Error('checksum')
  return validated(JSON.parse(body))
}
function fromSqlite(file) {
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    const tables = db.prepare('SELECT name,type FROM sqlite_schema LIMIT 2').all()
    if (tables.length !== 1 || tables[0].name !== 'profile' || tables[0].type !== 'table')
      throw Error('schema')
    const rows = db.prepare('SELECT body,checksum FROM profile LIMIT 2').all()
    if (rows.length !== 1 || db.prepare('PRAGMA quick_check(1)').get().quick_check !== 'ok')
      throw Error('integrity')
    return decode(rows[0].body, rows[0].checksum)
  } finally {
    db.close()
  }
}
function load(dir, fp) {
  const choices = []
  for (const [i, name] of files.slice(0, 2).entries())
    if (fp.parts[i]) {
      try {
        const file = path.join(dir, name)
        let value
        if (i === 0) value = fromSqlite(file)
        else {
          const { profile, checksum } = JSON.parse(read(file))
          value = decode(JSON.stringify(profile), checksum)
        }
        choices.push({ value, source: i ? 'JSON' : 'SQLite' })
      } catch {
        /* An invalid file is never executed as a SQL script or used to update the profile. */
      }
    }
  if (!choices.length) throw Error('invalid')
  if (choices.length === 2 && JSON.stringify(choices[0].value) !== JSON.stringify(choices[1].value))
    throw Error('divergent')
  return { ...choices[0], degraded: choices.length === 1 && fp.parts[0] !== null && fp.parts[1] !== null }
}
function write(dir, fp, value) {
  const body = JSON.stringify(value),
    checksum = hash(body),
    tmp = fs.mkdtempSync(path.join(dir, '.forma-'))
  const paths = files.map((x) => path.join(tmp, x))
  try {
    const db = new DatabaseSync(paths[0])
    try {
      db.exec('CREATE TABLE profile(body TEXT NOT NULL, checksum TEXT NOT NULL) STRICT')
      db.prepare('INSERT INTO profile VALUES(?,?)').run(body, checksum)
    } finally {
      db.close()
    }
    fs.chmodSync(paths[0], 0o600)
    fs.writeFileSync(paths[1], JSON.stringify({ profile: value, checksum }), { mode: 0o600, flush: true })
    fs.writeFileSync(paths[2], markdown(value), { mode: 0o600, flush: true })
    const next = fingerprint(tmp)
    if (fingerprint(dir).key !== fp.key) throw Error('changed')
    // Publish SQLite last. Interrupted multi-file updates are detected at the next preview.
    for (const i of [2, 1, 0]) {
      const dest = path.join(dir, files[i])
      if (fp.parts[i] && hash(read(dest)) !== fp.parts[i]) throw Error('changed')
      if (fp.parts[i]) fs.renameSync(paths[i], dest)
      else {
        fs.linkSync(paths[i], dest)
        fs.unlinkSync(paths[i])
      }
    }
    return next.key
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true })
  }
}
function describe(p) {
  return {
    at: p.at,
    subjects: p.personal.subjects.map((x) => x.name),
    chats: p.personal.chats.length,
    entries: p.personal.entries.length,
  }
}
function portable(db, notify = () => {}) {
  let timer
  const config = () => db.get('portable')
  const cancel = () => {
    clearTimeout(timer)
    timer = null
  }
  function inspect() {
    const dir = db.get('folder'),
      state = config(),
      fp = fingerprint(dir)
    const owned = state?.dir === dir && state.key === fp.key
    const preview = {
      key: fp.key,
      empty: fp.empty,
      enabled: !!(owned && state.auto),
      canSave: owned || (fp.empty && !state),
      local: db.get('personal')?.subjects.length || 0,
      undo: db.get('undo')?.at,
    }
    if (fp.empty) return preview
    const { value, source, degraded } = load(dir, fp)
    return { ...preview, ...describe(value), source, degraded }
  }
  function save(key) {
    const state = config(),
      dir = db.get('folder'),
      fp = fingerprint(dir)
    if (fp.key !== key || (state ? state.dir !== dir || state.key !== key : !fp.empty)) throw Error('changed')
    const value = snapshot(db)
    const signature = hash(JSON.stringify([value.personal, value.model]))
    const next = signature === state?.signature ? key : write(dir, fp, value)
    db.set('portable', { auto: true, key: next, dir, signature, at: next === key ? state?.at : value.at })
    cancel()
  }
  function flush() {
    cancel()
    const state = config()
    if (!state?.auto) return
    try {
      save(state.key)
    } catch {
      db.set('portable', { ...state, auto: false })
      notify(
        'Автокопирование остановлено. Проверь файлы Forma и доступ к папке в настройках. Локальные данные сохранены.',
      )
    }
  }
  function schedule() {
    if (!timer && config()?.auto) timer = setTimeout(flush, 4500)
  }
  function handle(task, data = {}) {
    try {
      if (task === 'undo' || task === 'restore') {
        if (db.get('personal')?.timer) return { error: 'Сначала поставь таймер на паузу.' }
        const dir = db.get('folder')
        let value,
          active = null
        if (task === 'restore') {
          const fp = fingerprint(dir)
          if (data.key !== fp.key || fp.empty) throw Error('stale preview')
          const result = load(dir, fp)
          value = result.value
          if (fingerprint(dir).key !== data.key) throw Error('changed')
          if (!result.degraded && (!fp.parts[2] || fp.parts[2] === hash(markdown(value))))
            active = {
              dir,
              key: fp.key,
              auto: false,
              signature: fp.parts.every(Boolean) ? hash(JSON.stringify([value.personal, value.model])) : null,
            }
        } else {
          value = validated(db.get('undo'))
          if (value.at !== data.at) throw Error('stale undo')
        }
        // A single portable file also works without the individual Obsidian note files.
        for (const s of value.personal.subjects) {
          if (s.file && !fs.existsSync(path.join(dir, `Forma-${s.id}.md`))) delete s.file
        }
        const previous = snapshot(db)
        db.transaction(() => {
          db.set('undo', previous)
          db.set('personal', value.personal)
          db.set('model', value.model)
          db.set('portable', active)
        })
        cancel()
        return { restored: true }
      }
      if (task === 'enable') save(data.key)
      if (task === 'disable') {
        cancel()
        const state = config()
        if (state) db.set('portable', { ...state, auto: false })
      }
      return { backup: inspect() }
    } catch {
      return {
        error:
          'Не удалось проверить копию. Проверь доступ к папке, целостность и совпадение файлов. Попробуй другую папку с одной исправной копией.',
        undo: db.get('undo')?.at,
      }
    }
  }
  function detach() {
    cancel()
    db.set('portable', null)
  }
  return { handle, schedule, flush, detach }
}
module.exports = { portable, snapshot, fingerprint, load, write, describe, hash, markdown }
