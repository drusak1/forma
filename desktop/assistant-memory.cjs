// A small, user-editable index in Form. Nothing here is an instruction to the agent.
const fs = require('node:fs'),
  path = require('node:path')
const { note, templates } = require('./diary-files.cjs')
const { restricted } = require('./vault-access.cjs')
const { digest } = require('./books.cjs')
const { z } = require('zod')
const memory = ['Ассистент', 'Память.md', 65536],
  habits = ['Привычки', 'Варианты.md', 128 * 1024]
const line = (n) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .refine(
      (t) =>
        !/[\p{Cc}\u2028\u2029]|\[\[|!\[|<[^>]+>|(?:https?:\/\/|file:|\/Users\/|\/home\/)|(?:sk-|gh[pousr]_)[a-zA-Z0-9_-]{12,}/iu.test(
          t,
        ),
    )
const topic = line(100).refine(
  (t) => /^[\p{L}\p{N} ,.-]+$/u.test(t) && t.split(',').every((w) => w.trim().length >= 2),
)
const memo = z.strictObject({
  op: z.literal('remember'),
  topic,
  text: line(500).refine((t) => !t.startsWith('Источник:')),
})
const source = z.strictObject({ op: z.literal('pin'), topic, id: z.uuid() })
const habit = z.strictObject({
  op: z.literal('habit'),
  title: line(200),
  month: z.string().regex(/^(?:\d{4}-(?:0[1-9]|1[0-2]))?$/),
  cue: line(200),
  minimum: line(200),
  minutes: z.int().min(1).max(1440),
})
const normalize = (v) => v.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/\s+/gu, ' ').trim()
const matches = (q, labels) =>
  labels.split(',').some((t) => {
    const key = normalize(t)
    if (key === 'всегда') return true
    return (
      (key.length >= 2 && q.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(key))) ||
      (key.includes(' ') && q.includes(key))
    )
  })
function readIndex(s) {
  const text = note(s.workspace, ...memory)?.text || ''
  return text.split(/\r?\n/).flatMap((row) => {
    const match = /^- \[([^\]]{2,100})\] (.+)$/u.exec(row)
    if (!match || !topic.safeParse(match[1]).success || !line(500).safeParse(match[2]).success) return []
    return [{ topic: match[1], value: match[2] }]
  })
}
function readSource(s, name) {
  const parts = name.split('/'),
    file = parts.pop()
  if (
    !file ||
    !/\.md$/iu.test(file) ||
    name.includes('\\') ||
    [...parts, file].some(
      (x) => !x || x.startsWith('.') || restricted(x) || /^(?:node_modules|Forma(?:-.*)?\.md)$/iu.test(x),
    )
  )
    throw Error('source')
  let dir = s.dir
  for (const part of parts) {
    dir = path.join(dir, part)
    if (
      dir.normalize() === s.workspace.normalize() ||
      !fs.lstatSync(dir).isDirectory() ||
      fs.realpathSync(dir).normalize() !== dir.normalize()
    )
      throw Error('source')
  }
  const data = note(dir, '.', file, 1024 * 1024)
  if (!data || data.text.includes('\0')) throw Error('source')
  return data.text.replace(
    /(?:[\w+.-]+:\/\/|\/(?:Users|Volumes|home)\/)\S+|(?:sk-|gh[pousr]_)[a-zA-Z0-9_-]{16,}/giu,
    '…',
  )
}
function context(s, query) {
  const result = { facts: [], notes: [], unavailable: [] },
    q = normalize(query)
  const seen = new Set()
  for (const row of readIndex(s).reverse()) {
    if (!matches(q, row.topic) || seen.has(row.value)) continue
    seen.add(row.value)
    if (!row.value.startsWith('Источник: ')) {
      if (result.facts.length < 12) result.facts.push(row.value)
      continue
    }
    if (result.notes.length + result.unavailable.length >= 2) continue
    const name = row.value.slice('Источник: '.length)
    try {
      const body = readSource(s, name)
      result.notes.push({ name, text: body.slice(0, 8000), truncated: body.length > 8000 })
    } catch {
      result.unavailable.push(name)
    }
  }
  return result
}
function prepareFile(s, raw, validate) {
  const item = z.discriminatedUnion('op', [memo, source, habit]).parse(raw)
  const isHabit = item.op === 'habit',
    target = isHabit ? habits : memory,
    root = s.workspace
  const existing = note(root, ...target),
    original = existing?.text || '',
    base = existing ? digest(original) : null
  let summary, addition, where, ref
  if (isHabit) {
    const { title, month, cue, minimum, minutes } = item,
      prior = templates(root)
    if (prior.issues.length || prior.items.length >= 100) throw Error('templates')
    if (prior.items.some((v) => normalize(v.title) === normalize(title) && (v.month || '') === month))
      throw Error('duplicate')
    if (!/^[^#]/u.test(title)) throw Error('format')
    addition = [
      `## ${title}`,
      month && `Месяц: ${month}`,
      `Сигнал → действие: ${cue}`,
      `Минимум: ${minimum}`,
      `Минуты: ${minutes}`,
    ]
      .filter(Boolean)
      .join('\n')
    summary = 'Вариант привычки без запуска цикла · ' + target.slice(0, 2).join('/') + '\n' + addition
    where = 'Привычки'
  } else {
    let value
    if (item.op === 'pin') {
      ref = s.files.get(item.id)
      validate(s, ref)
      const name = path.relative(s.dir, ref.file)
      readSource(s, name)
      value = line(500).parse('Источник: ' + name)
    } else value = item.text
    addition = `- [${item.topic}] ${value}`
    if (original.split(/\r?\n/).some((x) => normalize(x) === normalize(addition))) throw Error('duplicate')
    summary = `Память ассистента · ${target.slice(0, 2).join('/')}\nДля ИИ в следующих чатах · ${item.topic}\n${value}`
    where = 'Память'
  }
  const suffix =
    (existing ? '\n\n' : isHabit ? '# Варианты привычек\n\n' : '# Память ассистента\n\n') + addition + '\n'
  if (Buffer.byteLength(original + suffix) > target[2]) throw Error('full')
  function publish() {
    if (ref) validate(s, ref)
    const dir = path.join(root, target[0]),
      file = path.join(dir, target[1])
    const current = note(root, ...target)
    if ((current ? digest(current.text) : null) !== base) throw Error('changed')
    if (!current) {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 })
      if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir).normalize() !== dir.normalize())
        throw Error('unsafe')
      fs.writeFileSync(file, suffix, { flag: 'wx', mode: 0o600 })
    } else {
      const fd = fs.openSync(
        file,
        fs.constants.O_APPEND | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
      )
      try {
        const st = fs.fstatSync(fd)
        if (
          !st.isFile() ||
          st.nlink !== 1 ||
          st.size !== Buffer.byteLength(original) ||
          fs.readFileSync(fd, 'utf8') !== original
        )
          throw Error('changed')
        fs.writeSync(fd, suffix)
        fs.fsyncSync(fd)
      } finally {
        fs.closeSync(fd)
      }
    }
    if (note(root, ...target)?.text !== original + suffix) throw Error('changed')
  }
  return { summary, where, publish }
}
module.exports = { readIndex, context, prepareFile }
