// A projection isn't a second database. Only allow round-trippable text edits
// in an existing generated file. Never parse events, health data or counters.
const path = require('node:path'),
  fs = require('node:fs')
const { note } = require('./diary-files.cjs')
const { projections, writeProjections } = require('./journal.cjs')
const { hash, fingerprint, snapshot } = require('./portable.cjs')
const { randomUUID } = require('node:crypto')
function spec(id) {
  if (typeof id !== 'string') throw Error('id')
  if (/^\d{4}-\d{2}-\d{2}$/.test(id))
    return {
      file: `Дневник/${id}.md`,
      fields: [
        ['Главное', 'focus', 300],
        ['Дневник', 'text', 30000],
        ['Завтра', 'tomorrow', 300],
        ['Вечерний итог', 'gratitude', 500],
      ],
    }
  if (!/^\d{4}(-Q[1-4])?$/.test(id)) throw Error('period')
  const year = id.slice(0, 4),
    q = id.slice(5)
  return {
    file: `Планы/${year}/${q ? q + '/План' : 'Карта года'}.md`,
    fields: [
      [q ? id : 'Карта года · ' + id, 'goal', 1000],
      ...(!q ? [['Направления', 'areas', 8000]] : []),
      ['Заметки к плану', 'notes', 16000],
    ],
  }
}
function read(root, file) {
  const parts = file.split('/'),
    name = parts.pop()
  // Validate intermediate directories as well as the final path.
  if (fs.realpathSync(root) !== root) throw Error('root')
  for (const p of parts.slice(0, -1)) {
    root = path.join(root, p)
    if (!fs.lstatSync(root).isDirectory() || fs.realpathSync(root).normalize() !== root.normalize())
      throw Error('link')
  }
  return note(root, parts.at(-1), name, 4 * 1024 * 1024)?.text
}
function extract(text, fields) {
  const lines = text.split('\n'),
    out = {}
  for (const [label, key, limit] of fields) {
    const i = lines.indexOf((key === 'goal' ? '# ' : '## ') + label)
    if (i < 0) continue
    const body = []
    for (let n = i + 2; n < lines.length && lines[n].startsWith('    '); n++) body.push(lines[n].slice(4))
    const value = body.join('\n')
    if (!body.length || value.length > limit || value.includes('\0')) throw Error('format')
    out[key] = value
  }
  return out
}
function change(p, id, values) {
  const j = { ...p.journal }
  if (id.length === 10) j.days = { ...j.days, [id]: { ...j.days?.[id], ...values } }
  else
    for (const [k, v] of Object.entries(values)) {
      if (k === 'goal') j.goals = { ...j.goals, [id]: v }
      else j.strategy = { ...j.strategy, [k]: { ...j.strategy?.[k], [id]: v } }
    }
  return { ...p, journal: j }
}
const baseKey = (root, file) => 'review-base:' + hash(JSON.stringify([root, file]))
function remember(db, root, file, text) {
  if (!/^(?:Дневник\/\d{4}-\d\d-\d\d|Планы\/\d{4}\/(?:Карта года|Q[1-4]\/План))\.md$/.test(file)) return
  const key = baseKey(root, file),
    sum = hash(text + '\n')
  if (db.get(key)?.sum !== sum) db.set(key, { sum, text })
}
function inspect(db, id) {
  const root = db.get('folder'),
    state = db.get('portable'),
    { file, fields } = spec(id)
  if (
    !root ||
    !state?.auto ||
    state.dir !== root ||
    db.get('profile') !== 'personal' ||
    db.get('workspace') !== 'folder' ||
    fingerprint(root).key !== state.key
  )
    throw Error('folder')
  const raw = read(root, file),
    tag = raw?.match(/\n<!-- forma-journal:1 ([a-f0-9]{64}) -->\n?$/)
  if (!tag) throw Error('file')
  const p = db.get('personal'),
    local = projections(p).get(file),
    old = db.get(baseKey(root, file)),
    external = raw.slice(0, tag.index)
  if (local === undefined) throw Error('missing')
  const base = old?.sum === tag[1] ? old.text : local
  if (hash(base + '\n') !== tag[1]) throw Error('unknown base')
  const before = extract(base, fields),
    here = extract(local, fields),
    there = extract(external, fields),
    diff = []
  // Rebuild just the editable runs; the rest of the signed base must match byte for byte.
  const lines = base.split('\n')
  for (const [label, key] of fields) {
    if (before[key] === there[key]) continue
    if (there[key] === undefined || before[key] === undefined || here[key] === undefined) throw Error('field')
    if (key === 'goal' && p.journal?.strategy?.shareYear?.[id]) throw Error('shared')
    const i = lines.indexOf((key === 'goal' ? '# ' : '## ') + label)
    lines.splice(i + 2, before[key].split('\n').length, ...there[key].split('\n').map((l) => '    ' + l))
    diff.push({
      key,
      label: key === 'goal' ? 'Цель' : label,
      local: here[key],
      external: there[key],
      both: here[key] !== before[key] && here[key] !== there[key],
    })
  }
  if (lines.join('\n') !== external) throw Error('unsupported')
  if (!diff.length) throw Error('unchanged')
  return { p, root, file, raw, diff, stamp: hash(JSON.stringify([root, file, raw, local])) }
}
function reviewer(db, backup) {
  let pending
  function preview(id) {
    pending = null
    const { diff, stamp, file } = inspect(db, id)
    const ticket = randomUUID()
    pending = { ticket, id, stamp, until: Date.now() + 600000 }
    return { ticket, file, diff }
  }
  function commit({ ticket, keys }) {
    const grant = pending
    pending = null
    if (!grant || grant.ticket !== ticket || grant.until < Date.now() || !Array.isArray(keys))
      throw Error('ticket')
    const { p, root, file, raw, diff, stamp } = inspect(db, grant.id)
    if (stamp !== grant.stamp || !keys.length || keys.some((k) => !diff.some((x) => x.key === k)))
      throw Error('stale')
    const next = change(
      p,
      grant.id,
      Object.fromEntries(diff.filter((x) => keys.includes(x.key)).map((x) => [x.key, x.external])),
    )
    snapshot({ get: (k) => (k === 'personal' ? structuredClone(next) : db.get(k)) })
    const text = projections(next).get(file)
    backup.checkpoint(true)
    if (read(root, file) !== raw) throw Error('changed')
    db.transaction(() => {
      db.set('review-original:' + hash(raw), { file, raw })
      db.set('personal', next)
    })
    backup.schedule()
    // SQLite is durable first. If another editor wins the race, keep both versions.
    let written = false
    try {
      written = writeProjections(root, new Map([[file, text]]), { file, raw }).written === 1
      if (written) remember(db, root, file, text)
    } catch {}
    return { journal: next.journal, written }
  }
  return { preview, commit }
}
module.exports = { reviewer, remember }
