const { sensitive } = require('./vault-access.cjs')
const { DatabaseSync } = require('node:sqlite')
const { randomUUID } = require('node:crypto')
const path = require('node:path')
const { readPDF, signature, digest } = require('./books.cjs')
const normalize = (v) => v.normalize('NFC').toLowerCase().replaceAll('ё', 'е').replace(/\s+/gu, ' ').trim()
const common = new Set(
  'что как это для про или при нет раз мой мне тебя есть какой почему пример примере объясни расскажи тему темы урок урока сегодня давай дальше нужно нужно ли если когда надо хочу the and for with this about explain'.split(
    ' ',
  ),
)
function terms(value) {
  const words = normalize(value).match(/[\p{L}\p{N}]{3,}/gu) || []
  return [
    ...new Set(
      words
        .filter((w) => !common.has(w))
        .map((w) =>
          /^[а-я]{6,}$/u.test(w)
            ? w.replace(
                /(?:иями|ами|ями|ыми|ими|ого|его|ому|ему|ую|ой|ая|ое|ие|ые|ом|ым|ем|ий|ый|их|ых|ах|ях|ов|ей|ам|ям|а|я|у|е|и|ы|ю)$/u,
                '',
              )
            : w,
        ),
    ),
  ]
}
function budget(chat, mode) {
  if (chat?.fresh) return 0
  const q = chat?.messages.at(-1)?.content || ''
  if (/доказательств|докажи|строгий вывод|подробно выведи|prove\b/iu.test(q)) return 9000
  if (/лекци[юя]|подробный разбор|разв[её]рнутый|lecture/iu.test(q)) return 5000
  if (chat?.messages.length > 1 && q.length < 180 && !/объясни|разбери|поясни подробно/iu.test(q)) return 850
  if (/объясни|на примере|коротко|кратко|объясните/iu.test(q)) return 2300
  if ((chat?.mode || mode) === 'lecture') return 5000
  return 2300
}
// Proxy for a mixed Cyrillic/Latin payload. Limit only the serialized references, not chat history.
const estimate = (v) => Math.ceil(JSON.stringify(v).length / 2)
function trimRows(rows, max) {
  const result = []
  let left = max * 2 - 2
  for (const r of rows) {
    const size = JSON.stringify({ ...r, text: '' }).length + 1
    if (left - size < 80) break
    let text = r.text.slice(0, left - size)
    while (text && JSON.stringify(text).length - 2 > left - size)
      text = text.slice(0, Math.floor(text.length * 0.94))
    if (!text.trim()) continue
    const row = { ...r, text: text.toWellFormed() }
    left -= JSON.stringify(row).length + 1
    result.push(row)
  }
  return result
}
function* pieces(body, base = 0) {
  for (let start = 0; start < body.length;) {
    let end = Math.min(start + 1600, body.length)
    if (end < body.length) {
      const nl = Math.max(body.lastIndexOf('\n', end - 1), body.lastIndexOf('. ', end - 1))
      if (nl > start + 720) end = nl + 1
    }
    const text = body.slice(start, end)
    if (text.trim()) yield { text, offset: start + base }
    start = end
  }
}
function* sections(doc) {
  const { text, markdown } = doc
  const marks = markdown ? [...text.matchAll(/^#{1,3}\s+([^\n]{1,200})$/gm)] : []
  if (!marks.length || marks[0].index > 0) marks.unshift({ index: 0, 1: '' })
  for (let i = 0; i < marks.length; i++) {
    const { index, 1: heading } = marks[i]
    for (const p of pieces(text.slice(index, marks[i + 1]?.index), index))
      yield { ...p, heading, first: p.offset === index }
  }
}
// Only text of explicitly linked articles is indexed, never prior Q&A or model answers.
function* linked(article) {
  let page,
    source,
    offset = 0
  for (const [section, s] of article.sections.entries()) {
    if (article.pdf) page = s.page
    for (const part of s.text.split(/(?=^Источник: |^Страница PDF \d+\s*$)/mu)) {
      const ref = part.match(/^Источник: ([^\n]+?\.pdf) · стр\. PDF /iu)
      if (ref) {
        source = path.basename(ref[1])
        page = undefined
      } else if (part.startsWith('Источник: ')) {
        source = page = undefined
      }
      const n = part.match(/^Страница PDF (\d+)/u)
      if (n) page = Number(n[1])
      const clean = part.replace(/^Источник: ([^\n]+)/u, (_, label) => 'Источник: ' + path.basename(label))
      for (const p of pieces(clean, offset))
        yield { ...p, section, source, page, heading: article.title, first: p.offset === 0 }
      offset += part.length
    }
  }
}
function library(filename = ':memory:') {
  const db = new DatabaseSync(filename)
  db.exec(`PRAGMA secure_delete=ON;PRAGMA trusted_schema=OFF;
 CREATE TABLE IF NOT EXISTS files(sid TEXT,k TEXT,stamp TEXT,meta TEXT, PRIMARY KEY(sid,k));
 CREATE VIRTUAL TABLE IF NOT EXISTS passages USING fts5(sid UNINDEXED,k UNINDEXED,meta UNINDEXED,title,heading,body,tokenize='unicode61 remove_diacritics 2');`)
  const sql = (s) => db.prepare(s),
    put = sql('INSERT INTO passages VALUES(?,?,?,?,?,?)')
  const stamps = sql('SELECT stamp FROM files WHERE sid=? AND k=?')
  const same = (sid, k, stamp) => stamps.get(sid, k)?.stamp === stamp
  function drop(sid, k) {
    sql('DELETE FROM passages WHERE sid=? AND k=?').run(sid, k)
    sql('DELETE FROM files WHERE sid=? AND k=?').run(sid, k)
  }
  function transaction(fn) {
    db.exec('BEGIN')
    try {
      fn()
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function index(sid, k, stamp, meta, parts) {
    if (same(sid, k, stamp)) return
    transaction(() => {
      if (stamps.get(sid, k)) drop(sid, k)
      sql('INSERT INTO files VALUES(?,?,?,?)').run(sid, k, stamp, JSON.stringify(meta))
      for (const { text, heading = '', ...extra } of parts)
        put.run(sid, k, JSON.stringify(extra), meta.name, heading, text)
    })
  }
  const books = (sid) =>
    sql("SELECT meta FROM files WHERE sid=? AND k LIKE 'book:%'")
      .all(sid)
      .map((r) => JSON.parse(r.meta))
  async function addBook(sid, file, restoredId) {
    if (sensitive(file)) throw Error('private')
    const stamp = await signature(file),
      prior = books(sid).find((b) => b.file === file)
    if (prior?.stamp === stamp) return prior
    const pages = await readPDF(file)
    if ((await signature(file)) !== stamp) throw Error('changed')
    const id = prior?.id || restoredId || randomUUID(),
      meta = {
        id,
        stamp,
        file,
        name: path.basename(file),
        pages: pages.length,
        textPages: pages.filter((p) => p.trim().length > 40).length,
      }
    function* parts() {
      for (const [i, t] of pages.entries()) for (const p of pieces(t)) yield { ...p, page: i + 1 }
    }
    index(sid, 'book:' + id, stamp, meta, parts())
    return meta
  }
  async function resolve(sid, id, page) {
    const b = books(sid).find((b) => b.id === id)
    if (
      !b ||
      sensitive(b.file) ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > b.pages ||
      (await signature(b.file)) !== b.stamp
    )
      throw Error('unavailable')
    return b.file
  }
  function sync(sid, docs, articles) {
    const keys = new Set()
    for (const d of docs) {
      keys.add(d.key)
      index(sid, d.key, d.stamp || digest(d.text), { name: d.name }, sections(d))
    }
    for (const a of articles) {
      const k = 'article:' + a.id
      keys.add(k)
      index(sid, k, digest(JSON.stringify([2, a.title, a.sections, a.pdf])), { name: a.title }, linked(a))
    }
    for (const { k } of sql("SELECT k FROM files WHERE sid=? AND k NOT LIKE 'book:%'").all(sid))
      if (!keys.has(k)) transaction(() => drop(sid, k))
  }
  // The full textbook index is consulted only by the explicit one-shot action.
  async function searchBooks(sid, query) {
    const tokens = terms(query).slice(-30)
    if (!tokens.length) return []
    const match = tokens.map((w) => '"' + w + '"' + (w.length >= 5 ? '*' : '')).join(' OR ')
    const result = []
    for (const b of books(sid)) {
      try {
        if (sensitive(b.file) || (await signature(b.file)) !== b.stamp) continue
      } catch {
        continue
      }
      for (const row of sql(
        `SELECT meta,body,rank FROM passages WHERE passages MATCH ? AND sid=? AND k=? ORDER BY rank LIMIT 6`,
      ).all(match, sid, 'book:' + b.id)) {
        const { page, offset } = JSON.parse(row.meta)
        result.push({ book: b.id, page, offset, file: b.name, text: row.body, rank: row.rank })
      }
    }
    return result
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 5)
      .map(({ rank, ...row }) => row)
  }
  async function search(sid, docs, query, { chat, subject, includeLinked, plan = false } = {}) {
    if (chat?.fresh) return []
    const articles = includeLinked ? (subject?.articles || []).filter((a) => a.stepId && !a.pdfHash) : []
    const step = subject?.steps?.find((t) => t.id === chat?.stepId)
    const related = articles.filter((a) => step && a.stepId === step.id)
    sync(sid, docs, articles)
    const prompt = chat?.messages?.at(-1)?.content || ''
    const question = terms(prompt)
    const words = terms(query),
      tokens = [...new Set([...words.slice(0, 18), ...words.slice(-14)])]
    const rows = []
    const fields = 'rowid,k,meta,title,heading,body'
    if (tokens.length) {
      const match = tokens.map((w) => '"' + w + '"' + (w.length >= 5 ? '*' : '')).join(' OR ')
      rows.push(
        ...sql(
          `SELECT ${fields},bm25(passages,0,0,0,6,5,1) AS rank FROM passages WHERE passages MATCH ? AND sid=? AND k NOT LIKE 'book:%' ORDER BY rank LIMIT 100`,
        ).all(match, sid),
      )
    }
    for (const a of related)
      rows.push(
        ...sql(`SELECT ${fields} FROM passages WHERE sid=? AND k=? ORDER BY rowid LIMIT 28`).all(
          sid,
          'article:' + a.id,
        ),
      )
    const doc = docs.find((d) => d.key === 'doc')
    if (doc && !doc.markdown) {
      for (const dir of ['ASC', 'DESC'])
        rows.push(
          ...sql(`SELECT ${fields} FROM passages WHERE sid=? AND k='doc' ORDER BY rowid ${dir} LIMIT 1`).all(
            sid,
          ),
        )
    }
    const unique = new Map(),
      requested = normalize(query),
      lesson = normalize(step?.title || chat?.title || '')
    for (const r of rows) {
      if (unique.has(r.rowid)) continue
      const meta = JSON.parse(r.meta),
        isLinked = r.k.startsWith('article:'),
        document = r.k === 'doc'
      const article = isLinked && related.find((a) => 'article:' + a.id === r.k)
      if (isLinked && !article) continue
      if (
        article &&
        meta.source &&
        !meta.page &&
        r.body.trim().startsWith('Источник:') &&
        !r.body.trim().includes('\n')
      )
        continue
      const head = normalize(r.heading),
        title = normalize(path.parse(r.title).name)
      const exact = head && (head === lesson || requested.startsWith(head + ' ') || requested === head)
      const tok = new Set(terms(r.body)),
        label = new Set(terms(title + ' ' + head))
      const hits = tokens.filter((w) => tok.has(w)).length,
        named = tokens.filter((w) => label.has(w)).length
      const running = document && !doc.markdown
      if (!exact && !article && !running && !named && hits < Math.min(2, tokens.length || 1)) continue
      const questionHits = question.slice(0, 12).filter((w) => tok.has(w)).length
      const priority = article ? 4 : exact ? 3 : named ? 1 : 0
      const score =
        priority * 1000 +
        questionHits * 12 +
        named * 6 +
        hits +
        Number(meta.first && !!head) * 1.5 +
        Math.min(20, -(r.rank || 0))
      const row = {
        file: meta.source || r.title,
        text: r.body,
        offset: meta.offset,
        document,
        heading: r.heading || undefined,
        page: meta.page,
        article: article?.id,
        section: meta.section,
        inline: r.k === 'inline' || r.k === 'note',
      }
      unique.set(r.rowid, { row, score, priority, running, exact, article, questionHits })
    }
    const sorted = [...unique.values()].sort((a, b) => b.score - a.score)
    const direct = sorted.filter((x) => x.article || x.exact)
    // Avoid repeating a lesson introduction and its auto-generated index entry.
    if (direct.some((x) => x.article)) {
      const first = direct.findIndex((x) => x.article && x.row.offset === 0)
      if (first > 0) direct.unshift(...direct.splice(first, 1))
      const source = direct.findIndex((x) => x.article && x.row.page)
      if (source > 1) direct.splice(1, 0, ...direct.splice(source, 1))
      if (direct.length > 1)
        for (let i = direct.length - 1; i >= 0; i--) if (direct[i].row.document) direct.splice(i, 1)
    }
    const choice = direct.length && !plan ? direct : sorted
    if (!direct.length && doc && !doc.markdown) {
      const last = rows
        .filter((r) => r.k === 'doc')
        .map((r) => JSON.parse(r.meta).offset)
        .sort((a, b) => b - a)[0]
      const ix = choice.findIndex((x) => x.running && x.row.offset === last)
      const best = choice.findIndex((x) => x.running)
      if (ix > best + 1) choice.splice(best + 1, 0, ...choice.splice(ix, 1))
    }
    const selected = [],
      seen = new Set()
    for (const item of choice) {
      const r = item.row
      if (!item.running && !item.article && !item.exact && item.priority === 0 && selected.length >= 2)
        continue
      if (!item.article && !item.exact && !item.running && selected.length >= 4) continue
      const key = normalize(r.text)
      if (seen.has(key)) continue
      seen.add(key)
      selected.push(r)
      if (selected.length >= 16) break
    }
    // Do not let one large file displace all other relevant sources.
    const first = selected[0]
    if (first && !direct.length) {
      const other = selected.findIndex((r) => r.document !== first.document)
      if (other > 1) selected.splice(1, 0, ...selected.splice(other, 1))
    }
    return selected
  }
  return {
    same,
    books,
    addBook,
    resolve,
    search,
    searchBooks,
    remove: (sid, id) => transaction(() => drop(sid, 'book:' + id)),
    clear: (sid, all = false) =>
      transaction(() => {
        for (const { k } of sql('SELECT k FROM files WHERE sid=?').all(sid))
          if (all || !k.startsWith('book:')) drop(sid, k)
      }),
    close: () => db.close(),
  }
}
module.exports = { library, estimate, budget, trimRows }
