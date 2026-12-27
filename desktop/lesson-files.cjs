const { sensitive } = require('./vault-access.cjs')
// Local references only. The renderer never supplies a filesystem path or document text.
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { signature, readPDF } = require('./books.cjs')
const roles = ['theory', 'practice', 'solution']
const key = (sid, step) => `lesson-files:${sid}:${step}`
const limit = 32000
const fail = (message) => {
  throw Object.assign(new Error(message), { friendly: true })
}
function validRole(role) {
  if (!roles.includes(role)) fail('Выбери назначение материала.')
  return role
}
async function fileItem(file, role = 'theory') {
  const real = await fs.realpath(file),
    stat = await fs.stat(real)
  if (
    sensitive(real) ||
    sensitive(file) ||
    stat.nlink > 1 ||
    !/\.(md|txt|pdf)$/i.test(real) ||
    !stat.isFile() ||
    stat.size > 12 * 1024 * 1024
  )
    fail('Выбери MD, TXT или короткий PDF до 12 МБ.')
  const entry = { id: randomUUID(), file: real, role: validRole(role), name: path.basename(real) }
  if (/\.pdf$/i.test(real)) {
    const stamp = await signature(real),
      pages = await readPDF(real, 0, 24)
    if (!pages || pages.length > 24 || stamp !== (await signature(real)))
      fail('Нужен короткий PDF до 24 страниц. Для больших файлов используй учебники.')
    if (!pages.some((p) => p.trim())) fail('В PDF нет текста. Можно прикрепить изображение страницы в чате.')
    Object.assign(entry, { pages, stamp })
  }
  await readItem(entry)
  return entry
}
async function readItem(item, document) {
  if (sensitive(item.file)) fail('Личные материалы недоступны на занятии.')
  if (item.clip) {
    if (!document || sensitive(document.file) || document.link !== item.clip.link || !document.text)
      fail('Документ отключён.')
    const { start, end } = item.clip,
      body = document.text
    const low = body.indexOf(start),
      high = body.indexOf(end, low + start.length)
    if (low < 0 || high < 0 || body.indexOf(start, low + 1) !== -1 || high + end.length - low > 5000)
      fail('Раздел в документе изменился. Проверь границы отрывка.')
    return [{ text: body.slice(low, high + end.length), offset: low, document: true }]
  }
  if (item.text) return [{ text: item.text, offset: 0 }]
  if (item.pages) {
    const stamp = await signature(item.file)
    if (stamp !== item.stamp) {
      // Device identifiers can change on remount. Serve only the already saved pages,
      // not a new unverified extraction. Inode, size and modification time must agree.
      if (stamp.split(':').slice(1, 4).join(':') !== item.stamp?.split(':').slice(1, 4).join(':'))
        fail('PDF изменился. Прикрепи его заново.')
    }
    return item.pages.map((text, i) => ({ text: text.trim(), page: i + 1, offset: 0 })).filter((x) => x.text)
  }
  const stat = await fs.lstat(item.file)
  if (!stat.isFile() || stat.size > 1024 * 1024 || (await fs.realpath(item.file)) !== item.file)
    fail('Файл недоступен или перемещён.')
  const text = (await fs.readFile(item.file, 'utf8')).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim()
  if (!text || text.includes('\0')) fail('Файл пуст или не содержит текст.')
  return [{ text, offset: 0 }]
}
function lessonFiles(db) {
  const list = (id, step) => db.get(key(id, step)) || []
  async function manage({ id, step, op, item, role }, pick) {
    const exists = () =>
      db.get('personal')?.subjects.some((s) => s.id === id && s.steps?.some((t) => t.id === step))
    if (!exists()) fail('Тема больше не в плане.')
    let added
    if (op === 'lesson-add') {
      const file = await pick()
      if (!file) return {}
      added = await fileItem(file, role)
      if (!exists()) fail('План изменился.')
    }
    let files = list(id, step)
    if (added) {
      if (files.some((x) => x.file === added.file)) fail('Этот файл уже прикреплён.')
      if (files.length >= 16) fail('До 16 материалов на тему.')
      files.push(added)
    }
    if (op === 'lesson-remove') files = files.filter((x) => x.id !== item)
    if (op === 'lesson-role') files = files.map((x) => (x.id === item ? { ...x, role: validRole(role) } : x))
    if (op !== 'lesson-list') db.set(key(id, step), files)
    const doc = db.get('materials:' + id)
    return {
      handouts: await Promise.all(
        files.map(async (x) => {
          const info = { id: x.id, role: x.role, name: x.name, pages: x.pages?.filter(Boolean).length }
          try {
            const rows = await readItem(x, doc)
            return x.role === 'solution'
              ? info
              : {
                  ...info,
                  text: rows
                    .map((r) => r.text)
                    .join('\n\n')
                    .slice(0, limit),
                }
          } catch (e) {
            return { ...info, error: e.friendly ? e.message : 'Источник недоступен.' }
          }
        }),
      ),
    }
  }
  async function forChat(id, subject, chat, doc, mode) {
    if (chat.fresh || chat.subject !== id) return []
    const step = subject?.steps?.find((x) => x.id === chat.stepId)
    if (!step) return []
    const files = list(id, step.id)
    if (mode === 'solution' && !chat.messages.slice(0, -1).some((x) => x.role === 'user' && x.content.trim()))
      fail('Сначала отправь собственную попытку.')
    const rows = []
    for (const item of files.filter((x) => x.role === mode)) {
      try {
        const parts = await readItem(item, doc)
        for (const row of parts)
          rows.push({
            ...row,
            file: item.name,
            local: item.id,
            inline: !!item.text || item.role === 'solution',
            kind: item.role,
          })
      } catch {
        /* Missing files never trigger a search of the entire subject. */
      }
    }
    if (!files.length && db.get(key(id, step.id)) === null && doc.linked && mode === 'theory') {
      for (const a of subject.articles || []) {
        if (
          a.pdfHash ||
          a.stepId !== step.id ||
          a.sections.some((s) => /^Страница PDF \d+\s*$/mu.test(s.text)) ||
          a.sections.at(-1)?.page > 24
        )
          continue
        for (const [section, s] of a.sections.entries())
          rows.push({
            file: a.title,
            article: a.id,
            section,
            offset: 0,
            page: a.pdf ? s.page : undefined,
            text: s.text,
            kind: mode,
          })
      }
    }
    if (mode !== 'theory' && !rows.length)
      fail('В этом уроке нет доступных материалов выбранного типа. Проверь «Материалы урока».')
    return rows
  }
  async function locate(id, chat, row) {
    const step = db.get('personal')?.chats.find((c) => c.id === chat && c.subject === id)?.stepId
    const item = list(id, step).find((x) => x.id === row.local)
    if (!item || row.kind === 'solution') fail('Материал отключён.')
    const doc = db.get('materials:' + id)
    await readItem(item, doc)
    if (item.clip) return { link: doc.link }
    if (!item.file) fail('Текст доступен в карточке урока.')
    return { file: item.file }
  }
  return { manage, forChat, locate, list }
}
module.exports = { key, lessonFiles, fileItem, readItem, limit }
