const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
function store(file) {
  const db = new DatabaseSync(file)
  db.exec(
    `PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS data (name TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  )
  // Crash-safe incremental journal. Replacing the base and dropping the
  // pending edits is a single SQLite statement, including on restore/undo.
  db.exec(`CREATE TABLE IF NOT EXISTS profile_edits(seq INTEGER PRIMARY KEY, body TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS personal_reset AFTER INSERT ON data WHEN NEW.name='personal'
    BEGIN DELETE FROM profile_edits; END;`)
  const { merge } = require('./profile-delta.mjs')
  let cached,
    count = 0,
    bytes = 0
  const base = (key) => {
    const row = db.prepare('SELECT value FROM data WHERE name=?').get(key)
    return row ? JSON.parse(row.value) : null
  }
  function current() {
    if (cached) return cached
    let value = base('personal')
    count = bytes = 0
    for (const { body } of db.prepare('SELECT body FROM profile_edits ORDER BY seq').iterate()) {
      value = merge(value, body)
      count++
      bytes += body.length
    }
    cached = value
    return value
  }
  function get(key) {
    if (key !== 'personal') return base(key)
    // Existing callers (pause, snapshots, reconciliation) expect a private copy.
    return structuredClone(current())
  }
  function compact() {
    const value = current()
    if (count) set('personal', value)
  }
  function patch(raw, prepare) {
    if (typeof raw !== 'string') throw Error('delta')
    const previous = current(),
      next = merge(previous, raw)
    prepare(previous, next)
    if (count >= 127 || bytes + raw.length > 2_000_000) set('personal', next)
    else {
      db.prepare('INSERT INTO profile_edits(body) VALUES(?)').run(raw)
      count++
      bytes += raw.length
    }
    cached = next
  }
  function set(key, value) {
    db.prepare('INSERT OR REPLACE INTO data VALUES(?,?)').run(key, JSON.stringify(value))
    if (key === 'personal') {
      cached = undefined
      count = bytes = 0
    }
  }
  function pause() {
    for (const key of ['demo', 'personal']) {
      const d = get(key),
        t = d?.timer
      if (!t) continue
      const chat = d.chats.find((x) => x.id === t.chat)
      if (chat && t.beat > t.start)
        d.entries.unshift({
          id: t.id,
          chat: t.chat,
          date: chat.date,
          start: t.start,
          ms: t.beat - t.start,
          subject: chat.subject,
          text: chat.title,
          type: 'Таймер',
        })
      delete d.timer
      set(key, d)
    }
  }
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      fn()
      db.exec('COMMIT')
    } catch (e) {
      cached = undefined
      db.exec('ROLLBACK')
      throw e
    }
  }
  // Recover unfinished writes before workspace reconciliation or a new session.
  if (db.prepare('SELECT 1 FROM profile_edits LIMIT 1').get()) compact()
  return {
    get,
    set,
    patch,
    compact,
    pause,
    transaction,
    close: () => {
      try {
        if (count) compact()
      } finally {
        db.close()
      }
    },
  }
}
function noteFile(dir, id, base, next) {
  if (!/^[a-f0-9-]{36}$/.test(id) || !dir || fs.realpathSync(dir) !== dir) throw Error('invalid path')
  const file = path.join(dir, `Forma-${id}.md`)
  let value = null
  if (fs.existsSync(file)) {
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > 1024 * 1024 || stat.nlink !== 1) throw Error('invalid file')
    value = fs.readFileSync(file, 'utf8')
  }
  if (next === undefined) return { value }
  if (value !== base) return { conflict: true, value }
  if (typeof next !== 'string' || Buffer.byteLength(next) > 1024 * 1024) throw Error('size')
  if (value === null) fs.writeFileSync(file, next, { flag: 'wx', mode: 0o600 })
  else if (next !== value) {
    const tmp = path.join(dir, `.${randomUUID()}.tmp`)
    fs.writeFileSync(tmp, next, { flag: 'wx', mode: 0o600 })
    try {
      const check = noteFile(dir, id)
      if (check.value !== base) return { ...check, conflict: true }
      fs.renameSync(tmp, file)
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  }
  return { value: next }
}
module.exports = { store, noteFile }
