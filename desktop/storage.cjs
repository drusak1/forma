const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
function store(file) {
  const db = new DatabaseSync(file)
  db.exec(
    `PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS data (name TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  )
  const get = (key) => {
    const row = db.prepare('SELECT value FROM data WHERE name=?').get(key)
    return row ? JSON.parse(row.value) : null
  }
  function set(key, value) {
    db.prepare('INSERT OR REPLACE INTO data VALUES(?,?)').run(key, JSON.stringify(value))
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
      db.exec('ROLLBACK')
      throw e
    }
  }
  return { get, set, pause, transaction, close: () => db.close() }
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
