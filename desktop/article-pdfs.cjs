// Never accept a path from the renderer. Only the article picker/downloader may stage a document.
const { createHash } = require('node:crypto')
const fs = require('node:fs/promises'),
  path = require('node:path')
const digest = (b) => createHash('sha256').update(b).digest('hex')
function articlePdfs(root, db) {
  const dir = path.join(root, 'article-pdfs')
  let pending
  const referenced = (hash) => {
    const profile = db.get('personal'),
      matches = (a) => a.pdfHash === hash
    return profile?.looseArticles?.some(matches) || profile?.subjects?.some((s) => s.articles?.some(matches))
  }
  function stage(bytes, title, url) {
    const hash = digest(bytes)
    pending = { hash, bytes }
    return { pdfFile: { hash, bytes, title: title || 'Статья PDF', url } }
  }
  async function handle({ op, hash }) {
    if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) return { error: 'Некорректный документ.' }
    const f = path.join(dir, hash + '.pdf')
    if (op === 'pdf-discard') {
      if (pending?.hash === hash) pending = undefined
      return {}
    }
    try {
      if (op === 'pdf-store' && pending?.hash === hash) {
        const { bytes } = pending
        pending = undefined
        await fs.mkdir(dir, { recursive: true, mode: 0o700 })
        const tmp = path.join(dir, require('node:crypto').randomUUID() + '.tmp')
        try {
          await fs.writeFile(tmp, bytes, { flag: 'wx', mode: 0o600 })
          await fs.rename(tmp, f)
        } finally {
          await fs.rm(tmp, { force: true })
        }
        return {}
      }
      if (op === 'pdf-remove') {
        if (!referenced(hash)) require('./pdf-history.cjs').archive(db, f, hash)
        return {}
      }
      if (op === 'pdf-read' && referenced(hash)) {
        require('./pdf-history.cjs').materialize(f)
        const stat = await fs.lstat(f)
        if (stat.isFile() && stat.size <= 64 * 1024 * 1024) {
          const bytes = await fs.readFile(f)
          if (digest(bytes) === hash) return { pdfBytes: bytes }
        }
      }
    } catch {}
    return {
      error:
        op === 'pdf-store'
          ? 'Не удалось сохранить PDF на Mac.'
          : 'Локальная копия PDF отсутствует или изменилась. Добавь тот же файл ещё раз через «PDF или текст».',
    }
  }
  return { stage, handle }
}
module.exports = { articlePdfs }
