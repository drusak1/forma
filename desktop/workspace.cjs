// Resolve the workspace before the renderer reads or saves any study data.
const { noteFile } = require('./storage.cjs')
const { snapshot, fingerprint, load, write, describe, hash, markdown } = require('./portable.cjs')
const blank = () => ({ version: 1, subjects: [], chats: [], entries: [], due: [], rule: '' })
const signature = (v) => hash(JSON.stringify([v.personal, v.model]))
function reconcileNotes(dir, profile) {
  const conflicts = []
  for (const s of profile.subjects) {
    if (!s.note && !s.file) continue
    try {
      const { value } = noteFile(dir, s.id),
        base = s.file?.base ?? null
      if (value === null && base !== null) {
        conflicts.push(s.name)
        continue
      }
      if (value === s.note) {
        if (base !== value) s.file = { base: value, at: Date.now() }
        continue
      }
      if (value === base) {
        const result = noteFile(dir, s.id, base, s.note)
        if (result.conflict) {
          conflicts.push(s.name)
          continue
        }
        s.file = { base: s.note, at: Date.now() }
      } else if (base !== null && s.note === base) {
        s.note = value
        s.noteAt = Date.now()
        s.file = { base: value, at: Date.now() }
      } else conflicts.push(s.name)
    } catch {
      conflicts.push(s.name)
    }
  }
  return conflicts
}
function workspace(db, backup) {
  let selected = db.get('folder'),
    prompt = null,
    warning = ''
  if (db.get('profile') == null) db.set('profile', 'personal')
  if (!db.get('personal')) db.set('personal', blank())
  const folderMode = () => db.get('workspace') === 'folder'
  function candidate(dir) {
    const fp = fingerprint(dir)
    if (fp.empty) return { fp }
    const { value, source, degraded } = load(dir, fp)
    if (degraded || (fp.parts[2] && fp.parts[2] !== hash(markdown(value)))) throw Error('inconsistent')
    return { fp, value, source }
  }
  function preview(dir = selected, message = '') {
    selected = dir
    const local = db.get('personal')
    const base = { dir, local: local.subjects.map((s) => s.name), localChats: local.chats.length, message }
    if (!dir) return (prompt = base)
    try {
      const { fp, value, source } = candidate(dir)
      const current = snapshot(db)
      const same = !!value && signature(current) === signature(value)
      return (prompt = {
        ...base,
        key: fp.key,
        empty: fp.empty,
        source,
        same,
        ...(value ? describe(value) : {}),
      })
    } catch {
      return (prompt = {
        ...base,
        error:
          'Папка недоступна или файлы Forma не согласованы. Дождись синхронизации, проверь доступ или выбери другую папку. Локальные данные сохранены.',
      })
    }
  }
  function connect(dir, fp, value, replace) {
    const previous = snapshot(db)
    const next = structuredClone(replace ? value : previous)
    if (!replace && db.get('folder') !== dir) for (const s of next.personal.subjects) delete s.file
    if (replace && !fp.parts[2])
      for (const s of next.personal.subjects) {
        if (s.file && noteFile(dir, s.id).value === null) delete s.file
      }
    if (fingerprint(dir).key !== fp.key) throw Error('changed')
    const conflicts = reconcileNotes(dir, next.personal)
    const changed = !value || signature(next) !== signature(value) || !fp.parts.every(Boolean)
    const at = changed ? Date.now() : value.at
    const key = changed ? write(dir, fp, { ...next, at }) : fp.key
    db.transaction(() => {
      if (replace && signature(previous) !== signature(next)) db.set('undo', previous)
      if (replace && signature(previous) !== signature(next)) db.set('weeklyAuto', false)
      db.set('personal', next.personal)
      db.set('model', next.model)
      db.set('folder', dir)
      db.set('workspace', 'folder')
      db.set('portable', { auto: true, key, dir, signature: signature(next), at })
    })
    prompt = null
    warning = ''
    if (conflicts.length)
      warning = `Проверь конспекты: ${conflicts.join(', ')}. Внешние изменения не перезаписаны.`
  }
  function boot() {
    if (db.get('workspace') === 'local') return
    if (!folderMode() || !selected) return preview()
    const state = db.get('portable')
    try {
      const { fp, value } = candidate(selected)
      if (!value || !state?.auto || state.dir !== selected)
        return preview(selected, 'Проверь папку перед открытием.')
      const current = snapshot(db),
        localChanged = signature(current) !== state.signature
      const remoteChanged = state.key !== fp.key
      if (remoteChanged && localChanged && signature(current) !== signature(value))
        return preview(
          selected,
          'Данные изменились и здесь, и в папке. Открыть версию из папки или сохранить локальную в другой папке?',
        )
      if (remoteChanged && !localChanged && signature(current) !== signature(value)) {
        // A previously paired folder may have received a different profile or an older snapshot.
        const ids = new Set(value.personal.subjects.map((s) => s.id))
        const bookIds = (p) =>
          [...(p.readerBooks || []), ...p.subjects.flatMap((s) => s.readerBooks || [])].map((b) => b.id)
        const books = new Set(bookIds(value.personal))
        const articles = new Set(value.personal.looseArticles?.map((a) => a.id))
        if (
          bookIds(current.personal).some((id) => !books.has(id)) ||
          current.personal.looseArticles?.some((a) => !articles.has(a.id)) ||
          current.personal.subjects.some((s) => !ids.has(s.id)) ||
          !state.at ||
          value.at <= state.at
        )
          return preview(selected, 'В папке другая версия. Проверь её перед открытием.')
      }
      connect(selected, fp, value, remoteChanged && !localChanged)
    } catch {
      return preview(selected, 'Не удалось открыть хранилище автоматически.')
    }
  }
  function pick(dir) {
    return { startup: preview(dir) }
  }
  function handle(op, key) {
    if (db.get('personal')?.timer) return { error: 'Сначала поставь таймер на паузу.' }
    if (op === 'change') {
      finish()
      return pick(db.get('folder'))
    }
    if (!prompt) return { error: 'Папка уже выбрана.' }
    if (op === 'retry') return pick(selected)
    if (op === 'local') {
      backup.detach()
      const data = db.get('personal')
      for (const s of data.subjects) delete s.file
      db.transaction(() => {
        db.set('personal', data)
        db.set('workspace', 'local')
        db.set('folder', null)
      })
      prompt = null
      return { restored: true }
    }
    if (op !== 'open' || !selected || !key || key !== prompt.key) return { error: 'Сначала выбери папку.' }
    try {
      const { fp, value } = candidate(selected)
      if (fp.key !== key) return { startup: preview(selected, 'Файлы изменились. Проверь данные ещё раз.') }
      connect(selected, fp, value, !!value)
      return { restored: true }
    } catch {
      return {
        startup: preview(selected, 'Не удалось открыть папку. Проверь свободное место и права на запись.'),
      }
    }
  }
  function finish() {
    if (prompt) return
    if (folderMode() && db.get('portable')?.auto) {
      try {
        const dir = db.get('folder')
        if (fingerprint(dir).key === db.get('portable').key) {
          const data = db.get('personal')
          reconcileNotes(dir, data)
          db.set('personal', data)
        }
      } catch {
        /* flush handles unavailable folders */
      }
    }
    backup.flush()
  }
  return {
    boot,
    pick,
    handle,
    finish,
    get prompt() {
      return prompt
    },
    get warning() {
      return warning
    },
    folderMode,
  }
}
module.exports = { workspace }
