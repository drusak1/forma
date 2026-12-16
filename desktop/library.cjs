const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { renderLesson } = require('./lesson.cjs')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const safe = (title, limit = 56) =>
  Array.from(
    title
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N} ()_-]/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim(),
  )
    .slice(0, limit)
    .join('')
    .trim() || 'Forma'
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const stat = (p) => fs.lstatSync(p, { throwIfNoEntry: false })
function directory(parent, name, create = false) {
  const dir = path.join(parent, name)
  if (!stat(dir) && create) fs.mkdirSync(dir, { mode: 0o700 })
  if (!stat(dir)?.isDirectory()) throw Error('directory')
  return dir
}
// Keep the first directory even after a subject rename. Never claim an existing unrelated directory.
function shelf(root, subject, create) {
  if (!root || fs.realpathSync(root) !== root || !/^[0-9a-f-]{36}$/.test(subject.id)) throw Error('root')
  const marker = '.forma-' + subject.id
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const dir = path.join(root, entry.name)
    if (stat(path.join(dir, marker))?.isFile()) return directory(dir, 'Конспекты', create)
  }
  if (!create) return null
  const base = safe(subject.name, 48)
  const name = stat(path.join(root, base)) ? `${base} — ${subject.id.slice(0, 8)}` : base
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { mode: 0o700 })
  fs.writeFileSync(path.join(dir, marker), 'Forma\n', { flag: 'wx', mode: 0o600 })
  return directory(dir, 'Конспекты', true)
}
function summary(r) {
  const paragraphs = r.body
    .split(/\n\s*\n/)
    .map((s) => `<p>${esc(s)}</p>`)
    .join('')
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.title)} · Forma</title><style>body{margin:0 auto;padding:8vh 6vw;max-width:720px;color:#19253e;background:#fbfaf7;overflow-wrap:anywhere;font:19px/1.65 system-ui}small{color:#3553b6}h1{font-size:clamp(28px,5vw,42px);line-height:1.16;letter-spacing:-.03em}p{white-space:pre-wrap}p:first-of-type{border-top:1px solid #d6dae0;padding-top:24px}</style></head><body><main><small>FORMA &nbsp; / &nbsp; ИТОГ ЗАНЯТИЯ &nbsp; / &nbsp; ${new Date(r.at).toLocaleDateString('ru-RU')}</small><h1>${esc(r.title)}</h1>${paragraphs}</main></body></html>`
}
function checked(file, signature) {
  const s = stat(file)
  if (!s?.isFile() || s.nlink !== 1 || s.size > 3 * 1024 * 1024) return false
  return digest(fs.readFileSync(file)) === signature
}
function rendered(dir, record) {
  const html = record.kind === 'lesson' ? renderLesson(record.body) : summary(record)
  const hash = digest(html),
    filename = `${new Date(record.at).toLocaleDateString('sv-SE')} — ${safe(record.title)} — ${record.id.slice(0, 8)}${record.edition ? ' — ' + hash.slice(0, 8) : ''}.html`
  const file = path.join(dir, filename)
  return { html, hash, file }
}
function materialize(dir, record) {
  const { file, hash, html } = rendered(dir, record)
  if (!stat(file)) fs.writeFileSync(file, html, { flag: 'wx', mode: 0o600 })
  if (!checked(file, hash)) throw Error('changed')
  return file
}
// Retire only identical Forma-generated exports; never move external edits or symlinks.
function retire(dir, record, current) {
  const { file, hash } = rendered(dir, record)
  if (file === current || !stat(file)) return
  if (!checked(file, hash)) throw Error('changed')
  const dest = directory(dir, '.forma-history', true)
  const target = path.join(dest, require('node:crypto').randomUUID() + '.html')
  fs.renameSync(file, target)
}
// Copies of legacy exports have no structured source. Only explicitly catalogued HTML is opened.
function legacy(dir) {
  const file = path.join(dir, '.forma-import.json'),
    s = stat(file)
  if (!s) return []
  if (!s.isFile() || s.nlink !== 1 || s.size > 500000) throw Error('catalog')
  return JSON.parse(fs.readFileSync(file, 'utf8')).filter(
    (x) =>
      typeof x.name === 'string' &&
      !x.name.startsWith('.') &&
      path.basename(x.name) === x.name &&
      x.name.endsWith('.html') &&
      typeof x.title === 'string' &&
      Number.isSafeInteger(x.at) &&
      /^[a-f0-9]{64}$/.test(x.hash),
  )
}
function library(root, subject, openId) {
  const readings = subject.readings || [],
    dir = shelf(root, subject, readings.length > 0),
    items = []
  let selected,
    failed = false
  function item(id, title, at, kind, resolve) {
    const info = { id, title, at, kind }
    try {
      if (!openId || openId === id) {
        const file = resolve()
        if (openId === id) selected = file
      }
    } catch {
      info.unavailable = true
      failed = true
    }
    items.push(info)
  }
  for (const r of readings) {
    if (!/^[a-f0-9-]{36}$/.test(r.id)) throw Error('id')
    const current = { ...r, edition: !!r.versions?.length }
    if (r.trashed) {
      if (!openId)
        try {
          retire(dir, current)
        } catch {
          failed = true
        }
      continue
    }
    item(r.id, r.title, r.at, r.kind, () => {
      const file = materialize(dir, current)
      if (!openId && r.versions?.length) {
        const previous = { ...r, ...r.versions[0], edition: r.versions.length > 1 }
        try {
          retire(dir, previous, file)
        } catch {
          failed = true
        }
      }
      return file
    })
  }
  if (dir)
    for (const r of legacy(dir))
      item(r.hash, r.title, r.at, 'lesson', () => {
        const file = path.join(dir, r.name)
        if (!checked(file, r.hash)) throw Error('changed')
        return file
      })
  if (openId && !selected) throw Error('missing')
  return {
    items: items.sort((a, b) => b.at - a.at),
    selected,
    dir,
    error: failed
      ? 'Часть файлов изменилась или недоступна. Проверь папку: внешние правки не перезаписаны.'
      : undefined,
  }
}
module.exports = { library, shelf }
