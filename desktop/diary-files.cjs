const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { projections } = require('./journal.cjs')

// Only fixed locations below the paired workspace, never paths from the renderer.
function note(root, folder, name, limit) {
  const dir = path.join(root, folder),
    file = path.join(dir, name)
  for (const p of [root, dir]) {
    const st = fs.lstatSync(p, { throwIfNoEntry: false })
    if (!st && p === dir) return
    if (!st?.isDirectory() || fs.realpathSync(p).normalize() !== p.normalize()) throw Error('folder')
  }
  const st = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!st) return
  if (!st.isFile() || st.nlink !== 1 || st.size > limit) throw Error('file')
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
  try {
    const actual = fs.fstatSync(fd)
    if (actual.ino !== st.ino || actual.dev !== st.dev || actual.size !== st.size || actual.nlink !== 1)
      throw Error('changed')
    const bytes = Buffer.alloc(st.size)
    if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) throw Error('read')
    return { file, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  } finally {
    fs.closeSync(fd)
  }
}
function diaryFile(root, profile, day, auto) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('date')
  const relative = `Дневник/${day}.md`,
    label = path.basename(root) + '/' + relative
  const text = projections(profile).get(relative)
  if (text === undefined) return { label, status: 'empty' }
  const data = note(root, 'Дневник', day + '.md', 4 * 1024 * 1024)
  if (data) {
    const tag = data.text.match(/<!-- forma-journal:1 ([a-f0-9]{64}) -->\n$/)
    const body = tag && data.text.slice(0, tag.index)
    if (!tag || createHash('sha256').update(body).digest('hex') !== tag[1])
      return { label, status: 'conflict' }
    if (body === text + '\n') return { label, status: 'synced', file: data.file }
  }
  return { label, status: auto ? 'pending' : 'local' }
}
const templateName = 'Варианты.md'
function templates(root) {
  const data = note(root, 'Привычки', templateName, 128 * 1024),
    items = [],
    issues = []
  const blocks = (data?.text || '')
    .replace(/\r\n?/g, '\n')
    .split(/^##[ \t]+/m)
    .slice(1)
  if (data && !blocks.length) issues.push('Нужны заголовки «## Название привычки».')
  for (const block of blocks.slice(0, 100)) {
    const [title, ...lines] = block
      .trim()
      .split('\n')
      .map((s) => s.trim())
    const fields = new Map(
      lines
        .filter((l) => l.includes(':'))
        .map((l) => [l.slice(0, l.indexOf(':')).trim().toLowerCase(), l.slice(l.indexOf(':') + 1).trim()]),
    )
    const cue = fields.get('сигнал → действие') || fields.get('сигнал'),
      minimum = fields.get('минимум'),
      minutes = Number(fields.get('минуты')),
      month = fields.get('месяц') || undefined
    if (
      !title ||
      title.length > 200 ||
      !cue ||
      cue.length > 200 ||
      !minimum ||
      minimum.length > 200 ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 1440 ||
      (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
    ) {
      issues.push(`Проверь поля: ${title.slice(0, 80) || 'без названия'}.`)
      continue
    }
    items.push({ title, month, cue, minimum, minutes })
  }
  if (blocks.length > 100) issues.push('Показаны только первые 100 вариантов.')
  return { items, issues, label: path.basename(root) + '/Привычки/' + templateName, exists: !!data }
}
module.exports = { diaryFile, templates, note }
