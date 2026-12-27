const { sensitive } = require('./vault-access.cjs')
// One-off native picker or an explicitly paired, read-only Obsidian vault.
const { candidate, setting, restricted } = require('./vault-access.cjs')
const fs = require('node:fs'),
  p = fs.promises,
  path = require('node:path'),
  os = require('node:os')
const { randomUUID } = require('node:crypto'),
  { readPDF, digest } = require('./books.cjs'),
  { exercises } = require('./sheet.cjs'),
  { key, fileItem } = require('./lesson-files.cjs')
const exclude =
  /^(?:\.|node_modules$|Forma(?:-[a-f0-9-]{36})?\.(?:md|json|sqlite)$|credentials?\.|secrets?\.|passwords?\.)/i
const stamp = (s) => [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join(':')
const normal = (s) => s.normalize('NFKC').toLowerCase().replace(/ё/g, 'е')
const folderLabel = (name) =>
  normal(name)
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
const clean = (s) =>
  s
    .replace(/(?:[\w+.-]+:\/\/|\/(?:Users|Volumes|home)\/)\S+/giu, '…')
    .replace(/(?:sk-|gh[pousr]_)[a-zA-Z0-9_-]{16,}/g, '…')
function agentVault(db, home, base) {
  let session, pending, personal
  const memory = require('./assistant-memory.cjs')
  const library = require('./assistant-sync.cjs').assistantSync(base, {
    get: (k) => (k === 'assistant-library-folder' ? session : db.get(k)),
    set: () => {},
  })
  const scope = () => digest(db.get('folder') || 'local')
  const paired = () => candidate(db, base)
  function check() {
    const s = session
    if (!s || s.scope !== scope() || s.until < Date.now() || fs.realpathSync(s.dir) !== s.dir)
      throw Error('expired')
    if (s.vault && (db.get(setting) !== s.vault || paired()?.key !== s.vault)) throw Error('expired')
    const st = fs.lstatSync(s.dir)
    if (!st.isDirectory() || st.dev !== s.dev || st.ino !== s.ino) throw Error('expired')
    return s
  }
  function validate(s, row) {
    if (!row || s !== check() || fs.realpathSync(row.file) !== row.file) throw Error('changed')
    const st = fs.lstatSync(row.file)
    if (!st.isFile() || st.nlink !== 1 || stamp(st) !== row.stamp) throw Error('changed')
  }
  async function grant(pick) {
    const chosen = await pick()
    if (!chosen) return {}
    const dir = await p.realpath(chosen),
      st = await p.lstat(dir)
    if (
      sensitive(dir) ||
      !st.isDirectory() ||
      [path.parse(dir).root, os.homedir(), base].includes(dir) ||
      dir.startsWith(base + path.sep)
    )
      throw Error('root')
    open(dir, st)
    return { value: path.basename(dir) }
  }
  function open(dir, st, vault) {
    session = {
      vault,
      workspace: db.get('folder'),
      dir,
      root: dir,
      name: path.basename(dir),
      dev: st.dev,
      ino: st.ino,
      scope: scope(),
      until: vault ? Infinity : Date.now() + 3600000,
      files: new Map(),
      ids: new Map(),
    }
    pending = null
  }
  function access(op, key) {
    session = null
    pending = null
    const v = paired()
    if (op === 'disconnect') db.set(setting, null)
    if (op === 'connect') {
      if (!v || key !== v.key) throw Error('expired')
      db.set(setting, v.key)
    }
    if (!v) return {}
    const enabled = db.get(setting) === v.key
    if (enabled) open(v.dir, fs.lstatSync(v.dir), v.key)
    let memories = 0
    if (enabled) {
      try {
        memories = memory.readIndex(session).length
      } catch {
        memories = -1
      }
    }
    return { vault: { name: path.basename(v.dir), key: v.key, enabled, memories } }
  }
  async function text(s, row) {
    validate(s, row)
    if (row.pdf) {
      const pages = await readPDF(row.file, 0, 2500)
      validate(s, row)
      return pages.join('\n')
    }
    const fd = await p.open(row.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    try {
      if (stamp(await fd.stat()) !== row.stamp) throw Error('changed')
      const body = await fd.readFile('utf8')
      validate(s, row)
      return body.includes('\0') ? '' : body
    } finally {
      await fd.close()
    }
  }
  async function search(s, { q, content, offset = 0, within = '' }) {
    if (typeof q !== 'string' || q.length > 160 || !Number.isSafeInteger(offset) || offset < 0)
      throw Error('query')
    if (typeof within !== 'string' || within.length > 200 || within.split('/').some((v) => v === '..'))
      throw Error('query')
    // Match folder names against relative paths, never use model input as a path.
    const folders = normal(within).split('/').map(folderLabel).filter(Boolean)
    const terms = normal(q)
        .split(/[\s/]+/u)
        .filter(Boolean),
      hits = []
    if (s.vault && !terms.length && !folders.length) throw Error('narrow')
    let skipped = 0,
      bytes = 0,
      limited = false,
      visited = 0
    async function walk(dir, depth) {
      if (depth > 32 || limited || (await p.realpath(dir)) !== dir) {
        skipped++
        return
      }
      for (const ent of await p.readdir(dir, { withFileTypes: true })) {
        if (s !== session) throw Error('expired')
        if (++visited > 60000 || limited) {
          limited = true
          return
        }
        if (ent.isSymbolicLink() || exclude.test(ent.name)) continue
        if (restricted(ent.name)) continue
        const file = path.join(dir, ent.name)
        if (file === dbFolder || file === base) continue
        if (ent.isDirectory()) {
          await walk(file, depth + 1).catch(() => skipped++)
          continue
        }
        if (!ent.isFile() || !/(?:\.md|\.txt|\.pdf)$/iu.test(file)) continue
        if (folders.length) {
          const parts = path.relative(s.dir, dir).split(path.sep).map(folderLabel)
          if (!parts.some((_, i) => folders.every((name, n) => parts[i + n] === name))) continue
        }
        const name = path.relative(s.dir, file),
          pdf = /\.pdf$/i.test(file),
          folded = normal(name)
        const missing = terms.filter((t) => !folded.includes(t))
        if (missing.length && (!content || pdf)) continue
        try {
          const st = await p.lstat(file)
          if (st.nlink !== 1 || !st.isFile() || st.size > (pdf ? 256 : 1) * 1024 ** 2) {
            skipped++
            continue
          }
          const row = { file, name, pdf, stamp: stamp(st) }
          let snippet = ''
          if (missing.length) {
            if ((bytes += st.size) > 64 * 1024 ** 2) {
              skipped++
              continue
            }
            const body = await text(s, row),
              flat = normal(body)
            if (!missing.every((t) => flat.includes(t))) continue
            const i = Math.max(0, flat.indexOf(missing[0]) - 80)
            snippet = clean(body.slice(i, i + 230))
          }
          hits.push({ row, snippet })
        } catch {
          skipped++
        }
      }
    }
    const dbFolder = db.get('folder')
    await walk(s.dir, 0)
    if (s !== check()) throw Error('expired')
    const files = hits
      .sort((a, b) => a.row.name.localeCompare(b.row.name, undefined, { numeric: true }))
      .slice(offset, offset + 30)
      .map(({ row, snippet }) => {
        const k = row.file + '\0' + row.stamp
        let id = s.ids.get(k)
        if (!id) {
          id = randomUUID()
          s.ids.set(k, id)
          s.files.set(id, row)
        }
        return { id, name: clean(row.name), snippet }
      })
    return { files, total: hits.length, skipped, limited: limited || bytes > 64 * 1024 ** 2 }
  }
  async function stage(s, items) {
    pending = null
    if (!Array.isArray(items) || !items.length || items.length > 60) throw Error('size')
    const updates = [],
      seen = new Set(),
      prepared = []
    for (const { id, subject, step, role } of items) {
      const row = s.files.get(id)
      validate(s, row)
      if (
        !['practice', 'theory'].includes(role) ||
        /(?:solutions?|answers?|ответ|решени)/iu.test(row.name) ||
        seen.has(id)
      )
        throw Error('role')
      seen.add(id)
      const sub = db.get('personal').subjects.find((t) => t.id === subject && !t.archived)
      if (!sub?.steps?.some((t) => t.id === step)) throw Error('step')
      const entry = await fileItem(row.file, role)
      validate(s, row)
      const address = key(subject, step),
        list = db.get(address) || []
      const prev = list.find((x) => x.file === row.file)
      if (prev && (prev.role !== role || prev.stamp !== entry.stamp)) throw Error('conflict')
      if (!prev && list.length + updates.filter((x) => x.address === address && x.add).length >= 16)
        throw Error('full')
      const item = { id, added: !prev }
      if (role === 'practice') {
        if (
          sub.homework?.some((h) =>
            h.files?.some((ref) => db.get('homework-file:' + ref.id)?.file === row.file),
          )
        )
          throw Error('duplicate')
        const pages = entry.pages || [await text(s, row)]
        item.tasks = exercises(pages)
        ;[item.ref] = await home.pick([row.file], { stamp: row.stamp, label: entry.name })
        validate(s, row)
      }
      updates.push({ address, row, entry, add: !prev, subject, step, ref: item.ref })
      prepared.push(item)
    }
    if (s !== check()) throw Error('changed')
    pending = { id: randomUUID(), s, updates }
    return { ticket: pending.id, prepared }
  }
  // Called inside the same SQLite transaction as the profile write, only after approval.
  function bind(ticket, next) {
    const batch = pending
    if (!batch || batch.id !== ticket) throw Error('stale')
    for (const v of batch.updates) {
      validate(batch.s, v.row)
      const sub = next.subjects.find((x) => x.id === v.subject && !x.archived)
      if (
        !sub?.steps?.some((t) => t.id === v.step) ||
        (v.ref && !sub.homework?.some((h) => h.files?.some((f) => f.id === v.ref.id)))
      )
        throw Error('step')
      const list = db.get(v.address) || [],
        old = list.find((x) => x.file === v.row.file)
      if (v.add) {
        if (old || list.length >= 16) throw Error('changed')
        db.set(v.address, [...list, v.entry])
      } else if (!old || old.role !== v.entry.role || old.stamp !== v.entry.stamp) throw Error('changed')
      if (!db.get(v.address).some((x) => x.file === v.row.file && x.role === v.entry.role))
        throw Error('verify')
    }
  }
  // Tickets are one-use and scoped to the current session and workspace. Never take
  // the journal diff or destination path on trust from the renderer.
  function stagePersonal(items) {
    personal = null
    if (db.get('profile') !== 'personal' || !Array.isArray(items) || !items.length) throw Error('invalid')
    const fileOnly = ['remember', 'pin', 'habit'].includes(items[0]?.op)
    if (fileOnly && (items.length !== 1 || !check().vault)) throw Error('one')
    const plan = fileOnly
      ? memory.prepareFile(session, items[0], validate)
      : require('./assistant-life.cjs').proposal(db, items)
    const { summary, journal, where, day } = plan,
      ticket = 'life:' + randomUUID()
    personal = { plan, scope: scope(), ticket, session, until: Date.now() + 600000 }
    return { draft: { summary, journal, where, day, ticket, fileOnly } }
  }
  function take(ticket) {
    const entry = personal
    personal = null
    if (
      !entry ||
      entry.ticket !== ticket ||
      entry.scope !== scope() ||
      entry.session !== session ||
      entry.until < Date.now() ||
      db.get('profile') !== 'personal'
    )
      throw Error('changed')
    return entry.plan
  }
  function commitPersonal(ticket, previous, next) {
    take(ticket).commit(previous, next)
  }
  async function run(data, pick) {
    try {
      const op = data.op
      if (['resume', 'disconnect', 'connect', 'forget', 'pick'].includes(op)) personal = null
      if (op === 'personal-draft') return stagePersonal(data.items)
      if (op === 'publish') {
        if (!check().vault) throw Error('expired')
        take(data.ticket).publish()
        return { published: true }
      }
      if (op === 'context') {
        const s = check()
        if (!s.vault || typeof data.q !== 'string' || data.q.length > 6000) throw Error('expired')
        return { context: memory.context(s, data.q) }
      }
      if (op === 'forget') {
        session = null
        pending = null
        return {}
      }
      if (['resume', 'connect', 'disconnect'].includes(op)) return access(op, data.key)
      if (op === 'pick') return await grant(pick)
      const s = check()
      if (s.vault && !['search', 'read'].includes(op)) throw Error('readonly')
      if (op === 'catalog' || op === 'copy') {
        const result = await library(
          op === 'catalog'
            ? { op: 'scan', reuse: true, links: false }
            : { op: 'store', id: data.id, items: data.items },
        )
        if (check() !== s) throw Error('expired')
        return result
      }
      if (op === 'search') return { found: await search(s, data) }
      if (op === 'read') {
        const row = s.files.get(data.id),
          body = await text(s, row)
        let start = data.offset || 0
        if (!Number.isSafeInteger(start) || start < 0) throw Error('offset')
        if (data.q) {
          const at = normal(body).indexOf(normal(data.q), start)
          if (at < 0) return { value: 'Совпадений нет.' }
          start = Math.max(0, at - 250)
        }
        return {
          value: clean(body.slice(start, start + 3600)) || 'Текст не извлечён.',
          position: start,
          total: body.length,
        }
      }
      if (op === 'stage') return await stage(s, data.items)
      throw Error('op')
    } catch (e) {
      return {
        error:
          {
            changed: 'Данные изменились. Подготовь запись заново.',
            one: 'Для памяти или вариантов привычек подключи Obsidian и сохраняй по одному варианту.',
            templates: 'Проверь Варианты.md: ошибки формата или достигнут лимит.',
            future: 'Нельзя добавлять факты за будущий день.',
            rating: 'Нужна оценка от 1 до 5.',
            occupied: 'В этот день уже есть отметка. Измени её вручную в дневнике.',
            inactive: 'Нужен активный цикл привычки на выбранную дату.',
            goal: 'Укажи квартал и корректную метрику цели.',
            readonly: 'Для импорта и привязки выбери папку отдельно в меню чата.',
            narrow: 'Назови папку, файл или тему для поиска в Obsidian.',
            duplicate: 'Этот файл уже назначен. Проверь домашку и исключи повтор.',
            role: 'Повтор файла или листок с решениями. Выбери другие материалы.',
            full: 'Нет места в материалах урока.',
            conflict: 'Файл уже привязан с другой ролью или изменился.',
            expired: 'Выбери папку заново: доступ не выдан или истёк.',
          }[e.message] ||
          (data?.op === 'personal-draft'
            ? 'Уточни данные для записи. Память и привычки требуют отдельного подтверждения.'
            : data?.op === 'publish'
              ? 'Не удалось подтвердить запись. Проверь файл в Obsidian.'
              : data?.op === 'context'
                ? 'Не удалось прочитать память ассистента.'
                : '') ||
          'Проверь выбор папки, файла и темы. Для привязки нужен текстовый PDF до 24 страниц или MD/TXT.',
      }
    }
  }
  function verifyCopies(key, added) {
    if (check().vault) throw Error('readonly')
    for (const row of added) {
      if (!/^[a-f0-9]{64}$/.test(row.pdfHash)) throw Error('hash')
      const f = path.join(base, key === 'readerBooks' ? 'reader-books' : 'article-pdfs', row.pdfHash + '.pdf')
      if (fs.realpathSync(f) !== f || !fs.lstatSync(f).isFile()) throw Error('copy')
    }
  }
  return { run, bind, verifyCopies, commitPersonal }
}
module.exports = { agentVault }
