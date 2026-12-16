const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { randomUUID: uid, createHash } = require('node:crypto')
const { library, shelf } = require('../desktop/library.cjs')
const temp = (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-library-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const sample = () => ({
  id: uid(),
  name: 'алгоритмы',
  readings: [
    { kind: 'summary', body: '<script>unsafe</script>', id: uid(), title: 'Задача: a/b', at: 1700000000000 },
  ],
})
test('folders isolate same names, preserve renames and keep exports inside subject directories', (t) => {
  const root = temp(t),
    a = sample(),
    b = sample(),
    d = library(root, a).dir
  assert.equal(d, path.join(root, 'алгоритмы', 'Конспекты'))
  assert.notEqual(library(root, b).dir, d)
  a.name = 'новое имя'
  assert.equal(library(root, a).dir, d)
  assert.throws(() => library(root, a, b.readings[0].id))
  const c = sample()
  c.name = '../../test'
  assert.equal(path.dirname(path.dirname(library(root, c).dir)), root)
})
test('missing files regenerate, existing edits and symlinks are not replaced or opened', (t) => {
  const root = temp(t),
    s = sample(),
    open = () => library(root, s, s.readings[0].id).selected
  const file = open()
  const expected = fs.readFileSync(file, 'utf8')
  assert.ok(expected.includes('&lt;script&gt;'))
  fs.unlinkSync(file)
  assert.equal(fs.readFileSync(open(), 'utf8'), expected)
  fs.writeFileSync(file, 'changed')
  assert.throws(open)
  assert.equal(fs.readFileSync(file, 'utf8'), 'changed')
  fs.unlinkSync(file)
  fs.symlinkSync('missing', file)
  assert.throws(open)
  const dir = path.dirname(file)
  fs.rmSync(dir, { recursive: true })
  fs.symlinkSync(root, dir)
  assert.throws(open)
})
test('only catalogued legacy copies with matching hashes are available', (t) => {
  const root = temp(t),
    s = sample()
  s.readings = []
  const dir = shelf(root, s, true)
  const name = 'Окно.html',
    hash = createHash('sha256').update('lesson').digest('hex')
  fs.writeFileSync(path.join(dir, name), 'lesson')
  assert.equal(library(root, s).items.length, 0)
  fs.writeFileSync(
    path.join(dir, '.forma-import.json'),
    JSON.stringify([{ name, hash, title: 'Окно', at: 8 }]),
  )
  assert.equal(library(root, s, hash).selected, path.join(dir, name))
  fs.writeFileSync(path.join(dir, name), 'edited')
  assert.throws(() => library(root, s, hash))
})
test('only current HTML is visible after revision, trash and restore; foreign edits stay untouched', (t) => {
  const root = temp(t),
    s = sample(),
    r = s.readings[0],
    file = library(root, s, r.id).selected
  const dir = path.dirname(file),
    html = () => fs.readdirSync(dir).filter((n) => n.endsWith('.html'))
  s.readings = [{ ...r, title: 'new', body: 'revised', versions: [r] }]
  library(root, s)
  assert.equal(html().length, 1)
  assert.equal(fs.existsSync(file), false)
  s.readings[0].trashed = true
  assert.equal(library(root, s).items.length, 0)
  assert.equal(html().length, 0)
  s.readings[0].trashed = false
  const current = library(root, s, r.id).selected
  fs.writeFileSync(current, 'my changes')
  s.readings[0].trashed = true
  assert.ok(library(root, s).error)
  assert.equal(fs.readFileSync(current, 'utf8'), 'my changes')
})
