const { sensitive } = require('./vault-access.cjs')
// A homework file is a local reference issued by our picker. Portable profiles contain no paths.
const fs = require('node:fs/promises'),
  path = require('node:path'),
  { randomUUID } = require('node:crypto')
const { signature, readPDF, digest } = require('./books.cjs')
const convert = require('node:util').promisify(require('node:child_process').execFile)
const extensions = ['doc', 'docx', 'txt', 'md', 'pdf', 'jpg', 'jpeg', 'png']
const key = (id) => 'homework-file:' + id
function homeworkFiles(db) {
  const pending = new Map()
  async function pick(files, origin) {
    if (files.length > 4) throw Error('Выбери не более четырёх файлов.')
    const refs = []
    for (const file of files) {
      const ext = path.extname(file).slice(1).toLowerCase(),
        name = path.basename(file)
      if (
        sensitive(file) ||
        !extensions.includes(ext) ||
        name.length > 255 ||
        (await fs.lstat(file)).size > 12 * 1024 * 1024
      )
        throw Error('Нужны DOC, DOCX, PDF, PNG, JPG, MD или TXT до 12 МБ каждый.')
      const id = randomUUID(),
        stamp = await signature(file)
      const sha256 = digest(await fs.readFile(file))
      if ((origin && origin.stamp !== stamp) || stamp !== (await signature(file)))
        throw Error('Файл изменился.')
      pending.set(id, { file, name, ext, stamp, sha256, ...(origin ? { sheetLabel: origin.label } : {}) })
      refs.push({ id, name })
    }
    while (pending.size > 100) pending.delete(pending.keys().next().value)
    return refs
  }
  function register(subjects) {
    if (!pending.size) return
    for (const subject of subjects)
      for (const task of subject.homework || [])
        for (const ref of task.files || []) {
          const record = pending.get(ref.id)
          if (record && ref.name === record.name) {
            db.set(key(ref.id), { ...record, subject: subject.id })
            pending.delete(ref.id)
          }
        }
  }
  async function resolve(subject, id) {
    const record = typeof id === 'string' && (pending.get(id) || db.get(key(id)))
    if (
      !record ||
      sensitive(record.file) ||
      (record.subject && record.subject !== subject) ||
      !db.get('personal')?.subjects.some((s) => s.id === subject && !s.archived)
    )
      throw Error('Связь с файлом недоступна на этом Mac. Прикрепи его заново.')
    const stamp = await signature(record.file)
    if (stamp !== record.stamp) {
      // A metadata-only change is harmless only when the original bytes were hashed at registration.
      if (
        !record.sha256 ||
        stamp.split(':').slice(1, 4).join(':') !== record.stamp.split(':').slice(1, 4).join(':') ||
        digest(await fs.readFile(record.file)) !== record.sha256 ||
        stamp !== (await signature(record.file))
      )
        throw Error('Файл изменился. Прикрепи его заново.')
      return { ...record, stamp }
    }
    return record
  }
  async function inputs(subject, ids) {
    if (!Array.isArray(ids) || ids.length > 4) throw Error('Можно разобрать до четырёх файлов.')
    const parts = []
    let total = 0,
      images = 0
    for (const id of ids) {
      const { file, ext, stamp } = await resolve(subject, id)
      if (['png', 'jpg', 'jpeg'].includes(ext)) {
        const bytes = await fs.readFile(file)
        images += bytes.length
        if (images > 12 * 1024 * 1024) throw Error('Для распознавания выбери фото суммарно до 12 МБ.')
        const png = ext === 'png'
        if (
          png
            ? !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
            : bytes.readUInt16BE(0) !== 0xffd8
        )
          throw Error('Не удалось прочитать изображение.')
        parts.push({
          type: 'input_image',
          image_url: `data:image/${png ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`,
        })
      } else {
        const text =
          ext === 'doc' || ext === 'docx'
            ? (
                await convert(
                  '/usr/bin/textutil',
                  [
                    '-convert',
                    'txt',
                    '-encoding',
                    'UTF-8',
                    '-format',
                    ext,
                    '-noload',
                    '-nostore',
                    '-stdout',
                    '--',
                    file,
                  ],
                  { encoding: 'utf8', timeout: 15000, maxBuffer: 1024 * 1024 },
                )
              ).stdout
            : ext === 'pdf'
              ? (await readPDF(file, 0, 24))?.join('\n')
              : await fs.readFile(file, 'utf8')
        if (!text?.trim() || text.includes('\0'))
          throw Error(
            'Нужен текстовый PDF до 24 страниц, текстовый файл или фото страницы. Можно сохранить без разбора.',
          )
        total += text.length
        if (total > 40000)
          throw Error('Слишком много текста для разбора. Выбери до 40 000 знаков или сохрани без разбора.')
        parts.push({ type: 'input_text', text })
      }
      if ((await signature(file)) !== stamp) throw Error('Файл изменился. Прикрепи его заново.')
    }
    return parts
  }
  return { pick, register, resolve, inputs }
}
module.exports = { homeworkFiles, extensions }
