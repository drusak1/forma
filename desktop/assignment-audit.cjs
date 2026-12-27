// Match by registered file, not by exercise number, lesson, or basename. Never return local paths.
const { exercises } = require('./sheet.cjs')
const { key } = require('./lesson-files.cjs')
const { readPDF, signature } = require('./books.cjs')
const path = require('node:path')
function numbers(h) {
  const lines = h.items?.map((t) => t.text) || h.text.split('\n')
  const list = lines.map((t) =>
    /^\s*(?:задача|упражнение|задание|problem|exercise|task)\s*№?\s*(\d{1,4})(?=\s*(?:·|$))/iu.exec(t),
  )
  if (!list.length || list.some((m) => !m)) return null
  return list.map((m) => Number(m[1]))
}
async function assignmentAudit(db, home, subject, verify = false) {
  const s = db.get('personal')?.subjects.find((t) => t.id === subject && !t.archived)
  if (!s) throw Error('subject')
  const sources = new Map(),
    unlinked = [],
    theory = []
  const fileRow = (file) => {
    if (!sources.has(file))
      sources.set(file, {
        source: 'F' + (sources.size + 1),
        name: path.basename(file),
        attached: [],
        assigned: [],
      })
    return sources.get(file)
  }
  for (const [i, t] of (s.steps || []).entries())
    for (const f of db.get(key(subject, t.id)) || []) {
      if (f.role === 'theory') theory.push([i + 1, f.name])
      if (f.file && f.role === 'practice') fileRow(f.file).attached.push(i + 1)
    }
  const refs = new Map()
  for (const h of s.homework || []) {
    const lessons = h.lessonIds?.map((id) => s.steps?.findIndex((t) => t.id === id) + 1).filter(Boolean) || []
    const files = h.files || [],
      ns = files.length === 1 ? numbers(h) : null
    if (!files.length) {
      unlinked.push({ lessons, text: h.text.slice(0, 200), done: h.done })
      continue
    }
    for (const f of files) {
      const reg = db.get('homework-file:' + f.id)
      if (!reg || reg.subject !== subject || reg.name !== f.name) {
        unlinked.push({ lessons, unavailable: f.name })
        continue
      }
      const row = fileRow(reg.file)
      row.assigned.push({ lessons, numbers: ns, done: h.done, due: h.due })
      if (!refs.has(reg.file)) refs.set(reg.file, new Set())
      refs.get(reg.file).add(f.id)
    }
  }
  let checked = 0
  for (const [file, row] of sources) {
    const ns = row.assigned.flatMap((t) => t.numbers || []),
      unique = new Set(ns)
    row.duplicates = [...new Set(ns.filter((n, i) => ns.indexOf(n) !== i))]
    row.count = unique.size
    if (!verify || !refs.has(file) || !file.toLowerCase().endsWith('.pdf') || checked++ >= 80) continue
    try {
      const stamp = await signature(file)
      for (const id of refs.get(file)) await home.resolve(subject, id)
      const pages = await readPDF(file, 0, 24)
      if (!pages || (await signature(file)) !== stamp) throw Error('file')
      const actual = exercises(pages).map((t) => t.n)
      if (!actual.length || row.assigned.some((t) => !t.numbers)) {
        row.uncertain = true
        continue
      }
      row.recognized = actual.length
      row.missing = actual.filter((n) => !unique.has(n))
      row.extra = [...unique].filter((n) => !actual.includes(n))
    } catch {
      row.unavailable = true
    }
  }
  const rows = [...sources.values()]
  const covered = new Set([
    ...rows.flatMap((r) => [...r.attached, ...r.assigned.flatMap((x) => x.lessons)]),
    ...unlinked.flatMap((r) => r.lessons),
  ])
  return {
    sources: rows,
    theory,
    unlinked,
    empty: (s.steps || []).flatMap((t, i) => (covered.has(i + 1) ? [] : [i + 1])),
  }
}
module.exports = { assignmentAudit }
