const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { z } = require('zod')
const field = (n) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .refine(
      (s) =>
        !/[\u0000-\u0008\u000b-\u001f\u007f]|https?:\/\/|(?:^|\s)(?:\/Users\/|\/home\/|file:)|!\[|\[\[|forma-progress|[\w.+-]+@[\w.-]+\./iu.test(
          s,
        ),
    )
const schema = z.strictObject({
  format: z.literal('forma-knowledge-v1'),
  subject: field(200),
  source: field(200),
  concepts: z
    .array(
      z.strictObject({
        term: field(200),
        section: field(80),
        definition: field(1500),
        quote: field(300).refine((s) => s.length >= 12),
      }),
    )
    .min(1)
    .max(5),
})
function parse(text) {
  const match = /^```json[ \t]*\r?\n([\s\S]+?)\r?\n```$/u.exec(text.trim())
  if (!match) throw Error('format')
  return schema.parse(JSON.parse(match[1]))
}
function scan(root) {
  if (!root || !path.isAbsolute(root) || fs.realpathSync(root) !== root) throw Error('folder')
  let dir = root
  for (const part of ['Знания', 'Входящие']) {
    dir = path.join(dir, part)
    if (!fs.existsSync(dir))
      return { packets: [], issues: ['Нет папки Знания/Входящие в рабочей папке Forma.'] }
    if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir) !== dir) throw Error('folder')
  }
  const packets = [],
    issues = []
  let total = 0
  const names = fs
    .readdirSync(dir)
    .filter((n) => !n.startsWith('.') && /\.md$/i.test(n))
    .sort()
    .reverse()
  for (const name of names) {
    if (packets.length + issues.length >= 200 || total >= 4 * 1024 * 1024) {
      issues.push('Показана только часть файлов. Перенеси разобранные пакеты из входящих.')
      break
    }
    try {
      const file = path.join(dir, name),
        s = fs.lstatSync(file)
      if (!s.isFile() || s.nlink !== 1 || s.size > 65536 || fs.realpathSync(file) !== file)
        throw Error('file')
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      try {
        const st = fs.fstatSync(fd)
        if (!st.isFile() || st.ino !== s.ino || st.dev !== s.dev || st.size > 65536 || st.nlink !== 1)
          throw Error('file')
        const bytes = Buffer.alloc(st.size)
        if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) throw Error('read')
        total += bytes.length
        const digest = createHash('sha256').update(bytes).digest('hex')
        const packet = parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
        packets.push({ ...packet, name, digest })
      } finally {
        fs.closeSync(fd)
      }
    } catch {
      issues.push(`${name}: проверь шаблон, кодировку UTF-8 и размер до 64 КиБ.`)
    }
  }
  return { packets, issues }
}
module.exports = { parse, scan }
