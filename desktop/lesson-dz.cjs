// Resolve only existing, reviewed lesson attachments. No paths or PDF contents from the renderer.
const { exercises } = require('./sheet.cjs')
const { key, readItem } = require('./lesson-files.cjs'),
  { signature, readPDF } = require('./books.cjs'),
  path = require('node:path')
const solution = /(?:solutions?|answers?|ответ|решени)/iu
function practice(item) {
  return (
    item.role === 'practice' &&
    item.file &&
    ((item.stamp && /\.pdf$/i.test(item.file)) || /\.(?:md|txt)$/i.test(item.file)) &&
    !solution.test(path.basename(item.file) + ' ' + item.name)
  )
}
function lessonDz(db, homework) {
  const reviewed = new Map()
  async function collect(id, remember = false) {
    const s = db.get('personal')?.subjects.find((x) => x.id === id && !x.archived)
    if (!s) throw Error('subject')
    const seen = new Map(),
      existing = new Set(),
      whole = new Set(),
      ranges = new Set()
    for (const task of s.homework || [])
      for (const ref of task.files || []) {
        const record = db.get('homework-file:' + ref.id)
        if (record?.subject === id && record.worksheet) whole.add(record.file)
        else if (record?.subject === id && record.sheetLabel)
          ranges.add(JSON.stringify([record.file, record.sheetLabel]))
        else for (const step of task.lessonIds || []) existing.add(step + ':' + (record?.file || ref.name))
      }
    for (const [i, t] of (s.steps || []).entries()) {
      const files = db.get(key(id, t.id)) || [],
        theory = files.find(
          (x) => x.role === 'theory' && x.file && /\.pdf$/i.test(x.file) && !solution.test(x.name),
        )
      for (const f of files.filter(practice)) {
        const group = JSON.stringify([f.file, f.name]),
          file = path.basename(f.file)
        if (!seen.has(group)) seen.set(group, { file: f.file, name: file, label: f.name, links: [] })
        seen.get(group).links.push({
          step: t.id,
          number: i + 1,
          title: t.title,
          item: f.id,
          stamp: f.stamp,
          theory: theory && path.basename(theory.file),
          assigned:
            whole.has(f.file) ||
            ranges.has(group) ||
            existing.has(t.id + ':' + f.file) ||
            existing.has(t.id + ':' + file),
        })
      }
    }
    const rows = []
    for (const { file, links, ...rest } of seen.values()) {
      const actual = await signature(file).catch(() => null)
      if (remember && actual) reviewed.set(file, actual)
      rows.push({
        ...rest,
        links: links.map(({ stamp, ...link }) => ({
          ...link,
          available: !!actual && (stamp || reviewed.get(file)) === actual,
        })),
      })
    }
    return rows
  }
  async function prepare(id, groups) {
    if (!Array.isArray(groups) || !groups.length || groups.length > 80) throw Error('size')
    const rows = await collect(id),
      picked = new Set(),
      paths = []
    for (const ids of groups) {
      if (!Array.isArray(ids) || !ids.length) throw Error('missing')
      const row = rows.find((r) => r.links.some((t) => t.item === ids[0]))
      if (!row || picked.has(row)) throw Error('invalid')
      picked.add(row)
      for (const item of ids) {
        const link = row.links.find((t) => t.item === item && t.available && !t.assigned)
        if (!link) throw Error('stale')
        const file = db.get(key(id, link.step))?.find((x) => x.id === item && practice(x))
        if (!file || (file.stamp || reviewed.get(file.file)) !== (await signature(file.file)))
          throw Error('changed')
        if (item === ids[0]) paths.push(file)
      }
    }
    const refs = [],
      sheets = [],
      sources = new Map()
    let total = 0
    for (const f of paths) {
      const stamp = f.stamp || reviewed.get(f.file)
      const pages = f.pages || (f.stamp ? [] : (await readItem(f)).map((p) => p.text))
      const tasks = exercises(pages)
      if ((total += tasks.length) > 2000) throw Error('size')
      if (!sources.has(f.file)) sources.set(f.file, { selected: new Set(), index: sources.size })
      const source = sources.get(f.file)
      for (const { n } of tasks) {
        if (source.selected.has(n)) throw Error('overlap')
        source.selected.add(n)
      }
      // A lesson may intentionally contain a short extract. Only report missing numbers;
      // text outside the selection is never returned to the renderer or the model.
      if (f.pages && f.name !== path.basename(f.file) && !source.all) {
        const original = await readPDF(f.file, 0, 24).catch(() => null)
        source.all = original ? exercises(original).map((t) => t.n) : []
      }
      sheets.push({ tasks, source: source.index })
      refs.push(...(await homework.pick([f.file], { stamp, label: f.name })))
    }
    for (const src of sources.values())
      if (src.all) {
        const row = sheets.find((x) => x.source === src.index)
        row.outside = src.all.filter((n) => !src.selected.has(n))
      }
    return { homeworkFiles: refs, sheets }
  }
  return async (data) => {
    try {
      if (data.op === 'list') return { lessonTasks: await collect(data.subject, true) }
      if (data.op === 'prepare') return await prepare(data.subject, data.groups)
      throw Error('op')
    } catch (e) {
      if (e.message === 'overlap')
        return { error: 'Диапазоны задач одного листка пересекаются. Выбери один вариант.' }
      if (e.message === 'size') return { error: 'За раз можно обработать до 80 листков и 2000 задач.' }
      return { error: 'Материал или план изменился. Открой подбор заново и проверь файл урока.' }
    }
  }
}
module.exports = { lessonDz }
