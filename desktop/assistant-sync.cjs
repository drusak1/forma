// A scan is local, short-lived, and grants access only to files below a user-approved directory.
const fs = require('node:fs/promises'),
  path = require('node:path'),
  { constants } = require('node:fs'),
  { createHash, randomUUID } = require('node:crypto')
const exec = require('node:util').promisify(require('node:child_process').execFile)
const size = 1024 ** 2
const hash = (b) => createHash('sha256').update(b).digest('hex')
const pages = `ObjC.import('PDFKit');function run(argv){const d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));return String(d&&!d.isLocked?d.pageCount:0)}`
async function pageCount(file) {
  return Number(
    (await exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', pages, file], { timeout: 15000 })).stdout,
  )
}
function urlKey(raw) {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' || u.username || u.password || raw.length > 2048) return ''
    const arxiv =
      /^(?:www\.)?arxiv\.org$/.test(u.hostname) &&
      /^\/(?:abs|pdf)\/(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?$/.exec(u.pathname)
    if (arxiv) return 'arxiv:' + arxiv[1]
    u.hash = ''
    return u.href.replace(/\/$/, '')
  } catch {
    return ''
  }
}
async function read(file, max) {
  if ((await fs.realpath(file)) !== file) throw Error('path')
  const fd = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const stat = await fd.stat()
    if (!stat.isFile() || stat.size > max) throw Error('file')
    const bytes = Buffer.alloc(stat.size)
    let pos = 0
    while (pos < bytes.length) {
      const { bytesRead } = await fd.read(bytes, pos, bytes.length - pos, pos)
      if (!bytesRead) throw Error('changed')
      pos += bytesRead
    }
    return bytes
  } finally {
    await fd.close()
  }
}
function known(db) {
  const p = db.get('personal') || {},
    seen = new Set()
  for (const s of [p, ...(p.subjects || [])])
    for (const a of [...(s.readerBooks || []), ...(s.articles || []), ...(s.looseArticles || [])]) {
      if (a.pdfHash) seen.add(a.pdfHash)
      if (a.url) seen.add(urlKey(a.url))
    }
  return seen
}
function assistantSync(base, db, count = pageCount) {
  let session,
    locked = false
  const key = 'assistant-library-folder'
  async function scan(folder, links) {
    const root = await fs.realpath(folder),
      stamp = await fs.lstat(root)
    if (
      require('./vault-access.cjs').sensitive(root) ||
      !stamp.isDirectory() ||
      root === path.parse(root).root ||
      root === require('node:os').homedir() ||
      root === base
    )
      throw Error('root')
    const rows = [],
      seen = known(db),
      files = new Map(),
      id = randomUUID()
    let skipped = 0,
      duplicates = 0,
      visited = 0,
      limited = false
    const readFolder = /прочитан|прочтено|(?:^|\/)read(?:\/|$)/i
    async function walk(dir, depth) {
      if (depth > 14) {
        skipped++
        return
      }
      const children = await fs.readdir(dir, { withFileTypes: true })
      for (const ent of children) {
        if (++visited > 20000 || rows.length >= 1500) {
          limited = true
          break
        }
        if (
          require('./vault-access.cjs').restricted(ent.name) ||
          ent.name.startsWith('.') ||
          ent.isSymbolicLink() ||
          ent.name === 'node_modules'
        )
          continue
        const file = path.join(dir, ent.name),
          rel = path.relative(root, file),
          group = path.join(path.basename(root), rel)
        if (ent.isDirectory()) {
          if (file !== base && (await fs.realpath(file)) === file) await walk(file, depth + 1)
          continue
        }
        if (!ent.isFile()) continue
        const pdf = /\.pdf$/i.test(file)
        if (!pdf && !(links && /\.md$/i.test(file))) continue
        try {
          const b = await read(file, pdf ? 256 * size : size),
            digest = hash(b),
            done = readFolder.test(group)
          function add(item) {
            const token = randomUUID()
            files.set(token, { file, digest })
            rows.push({ ...item, token, path: rel })
          }
          if (pdf) {
            if (!b.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw Error('pdf')
            if (seen.has(digest)) {
              duplicates++
              continue
            }
            const n = await count(file)
            if (!Number.isInteger(n) || n < 1 || n > 2500) throw Error('pages')
            seen.add(digest)
            const bookOnly = b.length > 64 * size || n > 400
            const kind = bookOnly
              ? 'book'
              : /стать|articles?|papers?|surveys?|arxiv/i.test(group)
                ? 'article'
                : /книг|books?|учебник/i.test(group) || n >= 120
                  ? 'book'
                  : 'article'
            add({
              title: path.basename(file).slice(0, -4).slice(0, 250) || 'PDF',
              hash: digest,
              bytes: b.length,
              count: n,
              kind,
              bookOnly,
              done,
            })
          } else {
            for (const line of b.toString('utf8').split(/\r?\n/)) {
              for (const m of line.matchAll(/(?:\[([^\]\n]{1,250})\]\()?(https:\/\/[^\s<>\])"']+)/g)) {
                if (rows.length >= 1500) {
                  limited = true
                  return
                }
                const url = m[2].replace(/[.,;:]+$/, ''),
                  k = urlKey(url)
                if (!k || line[m.index - 1] === '!') continue
                if (seen.has(k)) {
                  duplicates++
                  continue
                }
                seen.add(k)
                add({
                  title: (m[1] || url).slice(0, 250),
                  url,
                  kind: 'article',
                  done: done || /✅|\[x\]/i.test(line),
                })
              }
            }
          }
        } catch {
          skipped++
        }
      }
    }
    await walk(root, 0)
    session = { id, files, rows }
    return { syncScan: { folder: path.basename(root), id, rows, skipped, duplicates, limited } }
  }
  async function store(data) {
    const s = session
    if (
      !s ||
      s.id !== data.id ||
      !Array.isArray(data.items) ||
      !data.items.length ||
      data.items.length > s.rows.length
    )
      throw Error('expired')
    const seen = known(db),
      created = [],
      used = new Set(),
      verified = new Set()
    try {
      for (const choice of data.items) {
        const { token, kind } = choice,
          r = s.rows.find((r) => r.token === token)
        if (
          !r ||
          used.has(token) ||
          !['book', 'article'].includes(kind) ||
          (r.url && kind !== 'article') ||
          (r.bookOnly && kind !== 'book')
        )
          throw Error('invalid')
        used.add(token)
        if (seen.has(r.hash || urlKey(r.url))) throw Error('duplicate')
        const ref = s.files.get(token)
        if (!r.hash && verified.has(ref.file)) continue
        const b = await read(ref.file, r.hash ? 256 * size : size)
        if (hash(b) !== ref.digest) throw Error('changed')
        verified.add(ref.file)
        if (!r.hash) continue
        const dir = path.join(base, kind === 'book' ? 'reader-books' : 'article-pdfs'),
          dest = path.join(dir, r.hash + '.pdf')
        await fs.mkdir(dir, { recursive: true, mode: 0o700 })
        if ((await fs.realpath(dir)) !== dir) throw Error('path')
        try {
          const fd = await fs.open(dest, 'wx', 0o600)
          created.push(dest)
          try {
            await fd.writeFile(b)
          } finally {
            await fd.close()
          }
        } catch (e) {
          if (e.code !== 'EEXIST') throw e
        }
        if (hash(await read(dest, 256 * size)) !== r.hash) throw Error('copy')
      }
      session = null
      return { syncStored: true }
    } catch (e) {
      for (const f of created) await fs.unlink(f).catch(() => {})
      throw e
    }
  }
  return async function handle(data, pick) {
    if (locked) return { error: 'Дождись завершения проверки.' }
    locked = true
    try {
      if (data.op === 'folder') return { value: db.get(key)?.name || '' }
      if (data.op === 'forget') {
        session = null
        db.set(key, null)
        return {}
      }
      if (data.op === 'store') return await store(data)
      if (data.op !== 'scan') throw Error('op')
      session = null
      const prev = db.get(key)
      let dir
      if (data.reuse && prev) {
        dir = prev.root
        const st = await fs.lstat(dir)
        if (
          st.isSymbolicLink() ||
          st.dev !== prev.dev ||
          st.ino !== prev.ino ||
          (await fs.realpath(dir)) !== dir
        )
          throw Error('changed')
      } else {
        dir = await pick()
        if (!dir) return {}
        dir = await fs.realpath(dir)
      }
      const result = await scan(dir, data.links === true),
        st = await fs.lstat(dir)
      db.set(key, { root: dir, name: path.basename(dir), dev: st.dev, ino: st.ino })
      return result
    } catch {
      return {
        error:
          data.op === 'store'
            ? 'Не удалось сверить или скопировать файлы. Проверь место на диске и запусти синк заново.'
            : 'Папка недоступна или изменилась. Выбери папку библиотеки через Finder.',
      }
    } finally {
      locked = false
    }
  }
}
// Only suggests an initial directory. This is not a grant to read the directory.
async function pickerHint(hint, appData) {
  if (typeof hint !== 'string' || !hint || hint.length > 2048 || hint.includes('\0')) return
  if (path.isAbsolute(hint)) return hint
  try {
    const u = new URL(hint)
    if (u.protocol !== 'obsidian:' || u.host !== 'open') return
    const name = u.searchParams.get('vault'),
      file = u.searchParams.get('file') || ''
    if (!name || file.split('/').includes('..') || path.isAbsolute(file)) return
    const config = JSON.parse(await fs.readFile(path.join(appData, 'obsidian', 'obsidian.json'), 'utf8'))
    const roots = Object.entries(config.vaults || {}).filter(
      ([id, v]) => v?.path && (id === name || path.basename(v.path).normalize() === name.normalize()),
    )
    if (roots.length !== 1) return
    const root = roots[0][1].path
    if (!path.isAbsolute(root)) return
    return path.join(root, /\.(?:md|pdf)$/i.test(file) ? path.dirname(file) : file)
  } catch {
    return
  }
}
module.exports = { assistantSync, urlKey, pickerHint }
