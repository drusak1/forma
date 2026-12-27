// A restore point is not read permission. Only materialize a PDF after a caller
// has checked the active profile; the normal reader still verifies its digest.
const fs = require('node:fs'),
  path = require('node:path')
function* snapshots(db) {
  yield db.get('undo')?.personal
  const versions = db.get('versions')
  if (Array.isArray(versions)) for (const v of versions) yield db.get('version:' + v.key)?.personal
}
function* hashes(p) {
  if (!p) return
  for (const s of [p, ...p.subjects])
    for (const list of [s.readerBooks, s.articles, s.looseArticles])
      for (const item of list || []) if (item.pdfHash) yield item.pdfHash
}
function retained(db, hash) {
  for (const p of snapshots(db)) for (const value of hashes(p)) if (value === hash) return true
  return false
}
function safe(dir) {
  return (
    fs.lstatSync(dir).isDirectory() &&
    fs.realpathSync(dir).normalize() ===
      path.join(fs.realpathSync(path.dirname(dir)), path.basename(dir)).normalize()
  )
}
function location(file) {
  return path.join(
    path.dirname(path.dirname(file)),
    'pdf-history',
    path.basename(path.dirname(file)) + '-' + path.basename(file),
  )
}
function archive(db, file, hash) {
  if (!fs.existsSync(file)) return
  if (!safe(path.dirname(file)) || !fs.lstatSync(file).isFile()) throw Error('unsafe')
  if (!retained(db, hash)) {
    fs.unlinkSync(file)
    return
  }
  const target = location(file),
    dir = path.dirname(target)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (!safe(dir)) throw Error('unsafe')
  fs.renameSync(file, target)
}
function materialize(file) {
  const prior = location(file)
  if (!fs.existsSync(file) && fs.existsSync(prior)) {
    if (!safe(path.dirname(prior)) || !fs.lstatSync(prior).isFile() || !safe(path.dirname(file)))
      throw Error('unsafe')
    fs.renameSync(prior, file)
  }
  return file
}
function prune(db, root) {
  const dir = path.join(root, 'pdf-history')
  if (!fs.existsSync(dir) || !safe(dir)) return
  const keep = new Set(hashes(db.get('personal')))
  for (const p of snapshots(db)) for (const hash of hashes(p)) keep.add(hash)
  for (const name of fs.readdirSync(dir)) {
    const match = /^(?:reader-books|article-pdfs)-([a-f0-9]{64})\.pdf$/.exec(name)
    if (match && !keep.has(match[1])) fs.unlinkSync(path.join(dir, name))
  }
}
module.exports = { archive, materialize, prune }
