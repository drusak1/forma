// A user-selected, standalone snapshot. Never deserialize a foreign SQLite database,
// follow the source Mac's paths or import credentials, grants or active URL fetches.
const fs = require('node:fs/promises'),
  path = require('node:path'),
  { constants, createReadStream } = require('node:fs'),
  { createHash, randomUUID } = require('node:crypto'),
  { z } = require('zod')
const { snapshot, validated, hash } = require('./portable.cjs'),
  { signature } = require('./books.cjs'),
  { key, readItem } = require('./lesson-files.cjs'),
  { sensitive } = require('./vault-access.cjs'),
  { notes } = require('./materials.cjs')
const MB = 1024 ** 2,
  manifestLimit = 128 * MB
const sha = z.string().regex(/^[0-9a-f]{64}$/),
  id = z.uuid(),
  plain = z.string().min(1).max(512),
  fileName = plain.refine((v) => !v.startsWith('.') && !/[\x00-\x1f/\\:]/u.test(v)),
  resource = z.strictObject({ sum: sha, name: fileName }),
  label = z.string().min(1).max(1024)
const handout = z
  .strictObject({
    id,
    role: z.enum(['theory', 'practice', 'solution']),
    name: label,
    resource: resource.optional(),
    pages: z.array(z.string().max(8000000)).max(24).optional(),
    text: z.string().min(1).max(1000000).optional(),
  })
  .refine((v) =>
    v.resource
      ? !v.text && /\.(md|txt|pdf)$/i.test(v.resource.name) && /\.pdf$/i.test(v.resource.name) === !!v.pages
      : !!v.text && !v.pages,
  )
const spec = z.strictObject({
  format: z.literal('forma-transfer-1'),
  profile: z.unknown(),
  courses: z.array(
    z.strictObject({
      subject: id,
      linked: z.boolean(),
      document: resource.optional(),
      notes: z.array(z.strictObject({ dirs: z.array(fileName).max(12), resource })).max(200),
      books: z.array(z.strictObject({ id, resource })),
      lessons: z.array(z.strictObject({ step: id, items: z.array(handout).max(100) })),
      home: z.array(
        z.strictObject({ id, resource, worksheet: z.boolean().optional(), sheetLabel: label.optional() }),
      ),
    }),
  ),
})
function check(ok) {
  if (!ok) throw Error('invalid transfer')
}
function media(p) {
  return [p, ...p.subjects].flatMap((s) => [
    ...(s.readerBooks || []).map((b) => ['reader-books', b.pdfHash]),
    ...[...(s.articles || []), ...(s.looseArticles || [])]
      .filter((a) => a.pdfHash)
      .map((a) => ['article-pdfs', a.pdfHash]),
  ])
}
async function dir(folder) {
  check(
    (await fs.lstat(folder)).isDirectory() && (await fs.realpath(folder)).normalize() === folder.normalize(),
  )
}
async function checksum(file, limit = 256 * MB) {
  const stamp = await signature(file),
    info = await fs.lstat(file)
  check(info.size <= limit && info.nlink === 1)
  const h = createHash('sha256')
  for await (const chunk of createReadStream(file, { flags: constants.O_RDONLY | constants.O_NOFOLLOW }))
    h.update(chunk)
  check((await signature(file)) === stamp)
  return h.digest('hex')
}
const write = (file, bytes) => fs.writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
async function copy(src, dest, sum, limit) {
  await fs.copyFile(src, dest, constants.COPYFILE_EXCL)
  try {
    await fs.chmod(dest, 0o600)
    check((await checksum(dest, limit)) === sum)
  } catch (e) {
    await fs.rm(dest, { force: true })
    throw e
  }
}
function counts(data) {
  return {
    pdf: media(data.profile.personal).length,
    lessons: data.courses.reduce((n, c) => n + c.lessons.reduce((m, l) => m + l.items.length, 0), 0),
    home: data.profile.personal.subjects.flatMap((s) => s.homework || []).flatMap((h) => h.files || [])
      .length,
    notes: data.courses.reduce((n, c) => n + c.notes.length, 0),
    books: data.courses.reduce((n, c) => n + c.books.length, 0),
  }
}
async function create({ db, index, base }, parent) {
  await dir(parent)
  check(!db.get('personal')?.timer)
  const profile = snapshot(db),
    courses = []
  const output = await fs.mkdtemp(path.join(parent, '.forma-copy-')),
    blob = (sum) => path.join(output, sum),
    saved = new Set(),
    cache = new Map()
  try {
    async function save(file, expected, limit = 256 * MB) {
      if (cache.has(file)) {
        const ref = cache.get(file)
        check(!expected || expected === ref.sum)
        return ref
      }
      check(!sensitive(file))
      const sum = await checksum(file, limit)
      check(!expected || sum === expected)
      if (!saved.has(sum)) {
        await copy(file, blob(sum), sum, limit)
        saved.add(sum)
      }
      const ref = { name: path.basename(file), sum }
      cache.set(file, ref)
      return ref
    }
    for (const [kind, sum] of media(profile.personal))
      await save(require('./pdf-history.cjs').materialize(path.join(base, kind, sum + '.pdf')), sum)
    for (const s of profile.personal.subjects) {
      const cfg = db.get('materials:' + s.id) || {},
        course = { subject: s.id, linked: !!cfg.linked, books: [], notes: [], lessons: [], home: [] }
      courses.push(course)
      if (cfg.file) course.document = await save(cfg.file, null, 8 * MB)
      else if (cfg.text) {
        const sum = hash(cfg.text)
        if (!saved.has(sum)) {
          await write(blob(sum), cfg.text)
          check((await checksum(blob(sum), 8 * MB)) === sum)
        }
        saved.add(sum)
        course.document = { name: 'Документ.txt', sum }
      }
      if (cfg.folder) {
        const scan = await notes(cfg.folder, db.get('folder'))
        check(!scan.skipped)
        for (const n of scan.docs)
          course.notes.push({
            dirs: n.name.split(path.sep).slice(0, -1),
            resource: await save(path.join(cfg.folder, n.name), null, MB),
          })
      }
      for (const b of index.books(s.id)) course.books.push({ id: b.id, resource: await save(b.file) })
      for (const step of s.steps || []) {
        const rows = db.get(key(s.id, step.id))
        if (!rows) continue
        const items = []
        course.lessons.push({ step: step.id, items })
        for (const row of rows) {
          const item = { id: row.id, name: row.name, role: row.role }
          items.push(item)
          if (row.file) {
            item.resource = await save(row.file, null, 12 * MB)
            if (row.pages) {
              check(
                (await signature(row.file)).split(':').slice(1, 4).join(':') ===
                  row.stamp.split(':').slice(1, 4).join(':'),
              )
              item.pages = row.pages
            }
          } else item.text = row.clip ? (await readItem(row, cfg)).map((x) => x.text).join('\n') : row.text
        }
      }
      for (const ref of (s.homework || []).flatMap((t) => t.files || [])) {
        if (course.home.some((x) => x.id === ref.id)) continue
        const row = db.get('homework-file:' + ref.id)
        check(row?.subject === s.id && row.name === ref.name)
        course.home.push({
          id: ref.id,
          resource: await save(row.file, row.sha256, 12 * MB),
          worksheet: row.worksheet,
          sheetLabel: row.sheetLabel,
        })
      }
    }
    const data = spec.parse({ format: 'forma-transfer-1', profile, courses }),
      text = JSON.stringify(data)
    check(
      !db.get('personal')?.timer &&
        hash(JSON.stringify(profile.personal)) === hash(JSON.stringify(snapshot(db).personal)),
    )
    check(Buffer.byteLength(text) <= manifestLimit)
    await write(path.join(output, 'manifest.json'), text)
    await write(path.join(output, 'manifest.sha256'), hash(text))
    const name =
      'Forma-' + new Date(profile.at).toISOString().replaceAll(':', '-') + '-' + randomUUID().slice(0, 8)
    await fs.rename(output, path.join(parent, name))
    return { name, ...counts(data) }
  } catch (e) {
    await fs.rm(output, { recursive: true, force: true })
    throw e
  }
}
function clean(db) {
  const p = db.get('personal')
  return (
    db.get('workspace') === 'local' &&
    db.get('profile') === 'personal' &&
    !db.get('folder') &&
    !db.get('undo') &&
    !db.get('versions')?.length &&
    p &&
    Object.keys(p).every(
      (k) =>
        ['version', 'subjects', 'entries', 'chats', 'due', 'rule'].includes(k) ||
        (Array.isArray(p[k]) && !p[k].length),
    ) &&
    !p.subjects.length &&
    !p.entries.length &&
    !p.chats.length &&
    !p.due.length &&
    !p.rule &&
    !p.timer
  )
}
async function inspect(source) {
  await dir(source)
  const file = path.join(source, 'manifest.json'),
    seal = path.join(source, 'manifest.sha256')
  const sum = await checksum(file, manifestLimit)
  await checksum(seal, 64)
  check(sum === (await fs.readFile(seal, 'utf8')))
  const text = await fs.readFile(file, 'utf8')
  check(hash(text) === sum)
  const data = spec.parse(JSON.parse(text))
  data.profile = validated(data.profile)
  const { personal: p } = data.profile
  check(
    p.subjects.length === data.courses.length &&
      new Set(data.courses.map((c) => c.subject)).size === data.courses.length,
  )
  for (const c of data.courses) {
    const s = p.subjects.find((x) => x.id === c.subject)
    check(
      s &&
        c.lessons.every((l) => s.steps?.some((t) => t.id === l.step)) &&
        new Set(c.lessons.map((l) => l.step)).size === c.lessons.length,
    )
    const refs = (s.homework || []).flatMap((t) => t.files || [])
    check(
      new Set(refs.map((x) => x.id)).size === c.home.length &&
        refs.every((r) => c.home.some((h) => r.id === h.id && r.name === h.resource.name)),
    )
  }
  return { data, sum, summary: { ...counts(data), at: data.profile.at } }
}
async function restore({ db, index, base }, source, expected) {
  check(clean(db))
  const { data, sum, summary } = await inspect(source)
  check(expected === sum)
  const root = await fs.mkdtemp(path.join(base, 'study-')),
    written = [],
    indexed = [],
    changes = new Map(),
    placed = new Map(),
    { personal: p, model } = data.profile
  const put = async (ref, dest, limit) => {
    const src = path.join(source, ref.sum)
    check(!sensitive(dest))
    if (placed.has(dest)) {
      check(placed.get(dest) === ref.sum)
      return dest
    }
    await checksum(src, limit).then((actual) => check(actual === ref.sum))
    await fs.mkdir(path.dirname(dest), { recursive: true, mode: 0o700 })
    await dir(path.dirname(dest))
    await copy(src, dest, ref.sum, limit)
    placed.set(dest, ref.sum)
    return dest
  }
  const asset = (ref, limit) => put(ref, path.join(root, ref.sum, ref.name), limit)
  try {
    for (const [kind, sum] of media(p)) {
      const dest = path.join(base, kind, sum + '.pdf')
      await fs.mkdir(path.dirname(dest), { recursive: true, mode: 0o700 })
      await dir(path.dirname(dest))
      try {
        check((await checksum(dest)) === sum)
      } catch (e) {
        if (e.code !== 'ENOENT') throw e
        await put({ sum }, dest, 256 * MB)
        written.push(dest)
      }
    }
    for (const c of data.courses) {
      const cfg = { linked: c.linked, revision: randomUUID() }
      if (c.notes.length) {
        cfg.folder = path.join(root, c.subject)
        cfg.count = c.notes.length
        for (const note of c.notes) {
          check(/\.(md|txt)$/i.test(note.resource.name))
          await put(note.resource, path.join(cfg.folder, ...note.dirs, note.resource.name), MB)
        }
      }
      if (c.document) {
        cfg.file = await asset(c.document, 8 * MB)
        cfg.text = await require('./materials.cjs').localDocument(cfg.file)
        cfg.at = Date.now()
      }
      changes.set('materials:' + c.subject, cfg)
      for (const h of c.home) {
        const { name, sum: sha256 } = h.resource,
          ext = path.extname(name).slice(1).toLowerCase()
        check(require('./homework.cjs').extensions.includes(ext))
        const file = await asset(h.resource, 12 * MB)
        changes.set('homework-file:' + h.id, {
          subject: c.subject,
          file,
          stamp: await signature(file),
          name,
          ext,
          sha256,
          worksheet: h.worksheet,
          sheetLabel: h.sheetLabel,
        })
      }
      for (const l of c.lessons) {
        const rows = []
        for (const { resource, ...row } of l.items) {
          if (resource) {
            row.file = await asset(resource, 12 * MB)
            if (row.pages) row.stamp = await signature(row.file)
          }
          await readItem(row, cfg)
          rows.push(row)
        }
        changes.set(key(c.subject, l.step), rows)
      }
      for (const b of c.books) {
        check(/\.pdf$/i.test(b.resource.name) && !index.books(c.subject).some((x) => x.id === b.id))
        const file = await asset(b.resource, 256 * MB)
        check((await index.addBook(c.subject, file, b.id)).id === b.id)
        indexed.push([c.subject, b.id])
      }
    }
    for (const s of p.subjects) delete s.file
    check(clean(db))
    db.transaction(() => {
      for (const [k, v] of changes) {
        check(!db.get(k))
        db.set(k, v)
      }
      db.set('personal', p)
      db.set('model', model)
      db.set('weeklyAuto', false)
      db.set('portable', null)
    })
    return summary
  } catch (e) {
    for (const [sid, id] of indexed) index.remove(sid, id)
    for (const file of written) await fs.rm(file, { force: true })
    await fs.rm(root, { recursive: true, force: true })
    throw e
  }
}
module.exports = { clean, create, inspect, restore }
