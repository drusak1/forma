const { sensitive } = require('./vault-access.cjs')
// A scan offers short-lived, subject-bound handles. Paths never come from the renderer.
const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { key, fileItem, readItem } = require('./lesson-files.cjs')
const { signature } = require('./books.cjs')
const fail = (message) => {
  throw Object.assign(new Error(message), { friendly: true })
}
const ignored = /^Forma(?:-[a-f0-9-]{36})?\.md$/i
const stamp = async (file) => {
  const s = await fs.lstat(file)
  if (!s.isFile() || s.nlink !== 1 || !s.size || s.size > (/\.pdf$/i.test(file) ? 12 : 1) * 1024 * 1024)
    return
  return signature(file)
}
function obsidianImport(db) {
  let current
  function subject(id) {
    const s = db.get('personal')?.subjects.find((v) => v.id === id && !v.archived)
    if (!s?.steps?.length || (db.get('profile') || 'personal') !== 'personal')
      fail('Сначала сохрани план активного предмета.')
    return s
  }
  const requireScan = (id, token) => {
    if (!current || current.id !== id || current.token !== token || Date.now() - current.at > 1800000)
      fail('Список устарел. Открой папку заново.')
    return current
  }
  async function scan(id, folder) {
    const s = subject(id),
      root = await fs.realpath(folder),
      blocked = db.get('folder')
    if (
      path.basename(root).startsWith('.') ||
      root === path.parse(root).root ||
      root === blocked ||
      (blocked && root.startsWith(blocked + path.sep))
    )
      fail('Выбери отдельную папку с учебными материалами.')
    const linked = new Map()
    for (const step of s.steps)
      for (const item of db.get(key(id, step.id)) || [])
        if (item.file) linked.set(item.file, { ...linked.get(item.file), [step.id]: item.role })
    const files = new Map(),
      rows = []
    let visited = 0,
      skipped = 0
    async function walk(dir, depth) {
      if (sensitive(dir) || dir === blocked || (await fs.realpath(dir)) !== dir) return
      if (++visited > 500 || depth > 12) fail('Выбери папку конкретного предмета: слишком много подпапок.')
      const entries = await fs.readdir(dir, { withFileTypes: true })
      if (entries.some((e) => /^Forma\.(json|sqlite)$/i.test(e.name))) {
        if (dir === root) fail('Это папка данных Forma. Выбери папку с учебными материалами.')
        return
      }
      for (const e of entries) {
        if (e.name.startsWith('.') || e.isSymbolicLink() || ignored.test(e.name) || sensitive(e.name))
          continue
        const file = path.join(dir, e.name)
        if (e.isDirectory()) {
          await walk(file, depth + 1)
          continue
        }
        if (!e.isFile() || !/\.(md|txt|pdf)$/i.test(e.name)) continue
        if (rows.length + skipped >= 1000) fail('Больше 1000 файлов. Выбери папку конкретного предмета.')
        const version = await stamp(file).catch(() => null)
        if (!version) {
          skipped++
          continue
        }
        const token = randomUUID(),
          name = path.relative(root, file)
        files.set(token, { file, version })
        rows.push({ token, name, attached: linked.get(file) || {} })
      }
    }
    await walk(root, 0)
    subject(id)
    current = { id, token: randomUUID(), files, at: Date.now() }
    return {
      token: current.token,
      folder: path.basename(root),
      skipped,
      rows: rows.sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true })),
    }
  }
  // Check only direct siblings of unchanged, explicitly linked course practice PDFs.
  // No recursion into the vault, no paths accepted from the renderer.
  async function nearby(id) {
    const s = subject(id),
      dirs = new Set(),
      linked = new Map(),
      files = new Map(),
      rows = []
    let skipped = 0
    for (const t of s.steps)
      for (const item of db.get(key(id, t.id)) || []) {
        if (!item.file) continue
        linked.set(item.file, { ...linked.get(item.file), [t.id]: item.role })
        if (
          item.role === 'practice' &&
          item.stamp &&
          /\.pdf$/i.test(item.file) &&
          item.stamp === (await signature(item.file).catch(() => null))
        )
          dirs.add(path.dirname(item.file))
      }
    const blocked = db.get('folder')
    let number = 0
    for (const root of dirs) {
      if (
        root === path.parse(root).root ||
        root === blocked ||
        (blocked && root.startsWith(blocked + path.sep)) ||
        path.basename(root).startsWith('.') ||
        (await fs.realpath(root)) !== root
      )
        continue
      const entries = await fs.readdir(root, { withFileTypes: true })
      if (entries.some((e) => /^Forma\.(json|sqlite)$/i.test(e.name))) continue
      number++
      for (const entry of entries) {
        if (
          !entry.isFile() ||
          entry.name.startsWith('.') ||
          !/[0-9]/.test(entry.name) ||
          !/(?:problem|seminar|lecture|exercise|task|семинар|лекци|задач|упражнен)/iu.test(entry.name) ||
          !/\.(?:pdf|md|txt)$/i.test(entry.name) ||
          /(?:solution|answers?|ответ|решени)/iu.test(entry.name)
        )
          continue
        const file = path.join(root, entry.name),
          version = await stamp(file).catch(() => null)
        if (!version) {
          skipped++
          continue
        }
        if (rows.length >= 500) fail('Слишком много материалов. Выбери папку конкретного курса.')
        const token = randomUUID()
        files.set(token, { file, version })
        rows.push({
          token,
          name: `${number} · ${path.basename(root)}/${entry.name}`,
          attached: linked.get(file) || {},
        })
      }
    }
    current = { id, token: randomUUID(), files, at: Date.now() }
    return { vaultScan: { token: current.token, folder: `Папок практики: ${number}`, skipped, rows } }
  }
  async function validate(row) {
    if (!row || (await stamp(row.file).catch(() => null)) !== row.version)
      fail('Файл изменился или перемещён. Открой папку заново.')
  }
  async function handle({ id, op, token, items, item, connected }, pick) {
    if (op === 'obsidian-forget') {
      if (current?.id === id && current.token === token) current = undefined
      return {}
    }
    subject(id)
    if (op === 'obsidian-nearby') return nearby(id)
    if (op === 'obsidian-scan') {
      const folder = connected ? db.get('materials:' + id)?.folder : await pick()
      if (!folder && connected) fail('Папка не подключена.')
      return folder ? { vaultScan: await scan(id, folder) } : {}
    }
    const batch = requireScan(id, token)
    if (op === 'obsidian-preview') {
      const row = batch.files.get(item)
      await validate(row)
      const entry = await fileItem(row.file)
      const parts = await readItem(entry)
      await validate(row)
      return {
        value: parts
          .map((x) => x.text)
          .join('\n\n')
          .slice(0, 1800),
      }
    }
    if (op !== 'obsidian-apply' || !Array.isArray(items) || !items.length || items.length > 100)
      fail('Выбери от 1 до 100 файлов.')
    const steps = new Set(subject(id).steps.map((t) => t.id)),
      seen = new Set(),
      ready = []
    for (const request of items) {
      const row = batch.files.get(request.token)
      if (
        !row ||
        seen.has(row.file) ||
        !steps.has(request.step) ||
        !['theory', 'practice', 'solution'].includes(request.role)
      )
        fail('Проверь список файлов и тем.')
      seen.add(row.file)
      try {
        await validate(row)
        const entry = await fileItem(row.file, request.role)
        if (entry.file !== row.file) fail('Путь изменился.')
        ready.push({ step: request.step, entry, row })
      } catch (e) {
        fail(
          `${path.basename(row.file)}: ${e.friendly ? e.message : 'Не удалось прочитать файл.'} Ничего не добавлено.`,
        )
      }
    }
    for (const { row } of ready) await validate(row)
    requireScan(id, token)
    const changed = new Map()
    let added = 0
    db.transaction(() => {
      const live = subject(id)
      for (const { step, entry } of ready) {
        if (!live.steps.some((t) => t.id === step)) fail('План изменился. Открой папку заново.')
        const k = key(id, step),
          list = changed.get(k) || db.get(k) || []
        if (list.some((f) => f.file === entry.file)) continue
        if (list.length >= 16) fail('До 16 материалов на тему. Ничего не добавлено.')
        list.push(entry)
        changed.set(k, list)
        added++
      }
      for (const [k, list] of changed) db.set(k, list)
    })
    current = undefined
    return { vaultResult: { added, topics: changed.size, duplicates: ready.length - added } }
  }
  return { handle }
}
module.exports = { obsidianImport }
