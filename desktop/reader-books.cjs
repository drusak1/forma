// The reading shelf is independent of the subject's optional text-search index.
const fs = require('node:fs'),
  fsp = fs.promises,
  path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { pipeline } = require('node:stream/promises')
const { download } = require('./articles.cjs')
const limit = 256 * 1024 * 1024
function readerBooks(root, db) {
  const dir = path.join(root, 'reader-books')
  const filename = (hash) => path.join(dir, hash + '.pdf')
  let pending, active
  const referenced = (hash) => {
    const p = db.get('personal'),
      matches = (b) => b.pdfHash === hash
    return p?.readerBooks?.some(matches) || p?.subjects?.some((s) => s.readerBooks?.some(matches))
  }
  async function signature(file) {
    const st = await fsp.lstat(file)
    if (!st.isFile() || st.size > limit) throw Error('file')
    return { length: st.size, key: [st.dev, st.ino, st.size, st.mtimeMs, st.ctimeMs].join(':') }
  }
  async function discard() {
    const old = pending
    pending = null
    if (old) await fsp.rm(old.file, { force: true })
  }
  async function stage(stream, title, url) {
    await discard()
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 })
    const file = path.join(dir, randomUUID() + '.tmp'),
      sum = createHash('sha256')
    let length = 0
    try {
      await pipeline(
        stream,
        async function* (chunks) {
          for await (const chunk of chunks) {
            length += chunk.length
            if (length > limit) throw Error('size')
            sum.update(chunk)
            yield chunk
          }
        },
        fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }),
      )
      const handle = await fsp.open(file, 'r')
      try {
        const { buffer } = await handle.read(Buffer.alloc(5), 0, 5, 0)
        if (buffer.toString() !== '%PDF-') throw Error('not pdf')
      } finally {
        await handle.close()
      }
      const hash = sum.digest('hex')
      pending = { hash, file }
      return { bookFile: { hash, title: title.slice(0, 250) || 'Книга PDF', url } }
    } catch (e) {
      await fsp.rm(file, { force: true })
      throw e
    }
  }
  async function handle({ op, hash, url, token, begin, end }, pick) {
    try {
      if (op === 'file') {
        const file = await pick()
        if (!file) return {}
        if (!/\.pdf$/i.test(file)) throw Error('type')
        await signature(file)
        return await stage(fs.createReadStream(file), path.basename(file))
      }
      if (op === 'link')
        return await download(url, {
          limit,
          consume: (stream, link) => stage(stream, path.basename(new URL(link).pathname), url),
        })
      if (op === 'range') {
        const session = active
        if (
          !session ||
          session.token !== token ||
          !Number.isSafeInteger(begin) ||
          !Number.isSafeInteger(end) ||
          begin < 0 ||
          end <= begin ||
          end > session.length ||
          end - begin > 1024 * 1024
        )
          throw Error('range')
        const f = await fsp.open(session.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
        try {
          if ((await signature(session.file)).key !== session.key) throw Error('changed')
          const bytes = Buffer.alloc(end - begin)
          let n = 0
          while (n < bytes.length) {
            const { bytesRead } = await f.read(bytes, n, bytes.length - n, begin + n)
            if (!bytesRead) throw Error('truncated')
            n += bytesRead
          }
          if ((await signature(session.file)).key !== session.key) throw Error('changed')
          return { pdfBytes: bytes }
        } finally {
          await f.close()
        }
      }
      if (op === 'close') {
        if (active?.token === token) active = null
        return {}
      }
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw Error('hash')
      if (op === 'discard') {
        if (pending?.hash === hash) await discard()
        return {}
      }
      if (op === 'store' && pending?.hash === hash) {
        const current = active?.file === pending.file ? active : null
        if (!current || (await signature(pending.file)).key !== current.key) throw Error('changed')
        await fsp.rename(pending.file, filename(hash))
        pending = null
        current.file = filename(hash)
        current.key = (await signature(current.file)).key
        return {}
      }
      if (op === 'remove') {
        if (!referenced(hash)) {
          if (active?.file === filename(hash)) active = null
          require('./pdf-history.cjs').archive(db, filename(hash), hash)
        }
        return {}
      }
      if (op === 'open' && (pending?.hash === hash || referenced(hash))) {
        const file =
            pending?.hash === hash ? pending.file : require('./pdf-history.cjs').materialize(filename(hash)),
          stamp = await signature(file)
        const sum = createHash('sha256')
        for await (const chunk of fs.createReadStream(file)) sum.update(chunk)
        if (sum.digest('hex') !== hash || (await signature(file)).key !== stamp.key) throw Error('changed')
        const token = randomUUID()
        active = { ...stamp, file, token }
        return { bookRange: { token, length: stamp.length } }
      }
    } catch {}
    return {
      error:
        op === 'file' || op === 'link'
          ? 'Нужен PDF до 256 МБ с Mac или по прямой публичной HTTPS-ссылке.'
          : 'Не удалось прочитать локальную копию книги. Добавь исходный PDF ещё раз.',
    }
  }
  return {
    handle,
    dispose() {
      if (pending) fs.rmSync(pending.file, { force: true })
    },
  }
}
module.exports = { readerBooks }
