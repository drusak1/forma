// A user-requested snapshot. No vault discovery, no user paths, no writes to the original notes.
const path = require('node:path')
const { createHash } = require('node:crypto')
const { knowledgeMap, states, kinds } = require('./knowledge-map.mjs')
const key = (s) => createHash('sha256').update(s).digest('hex').slice(0, 20)
const label = (v) =>
  String(v || '')
    .replace(/[^\p{L}\p{M}\p{N} ()+.,–—-]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
const block = (v) =>
  String(v)
    .split(/\r\n?|\n/)
    .map((x) => '    ' + x)
    .join('\n')
const folder = 'Знания/Граф/'
function projections(db, subject) {
  if (subject) {
    const one = db.subjects.find((x) => x.id === subject && !x.archived)
    if (!one) throw Error('subject')
    db = { ...db, subjects: [one] }
  }
  const filename = subject
    ? `Карта — ${Array.from(label(db.subjects[0].name)).slice(0, 40).join('').trim() || 'Предмет'} — ${key(subject)}.canvas`
    : 'Карта знаний.canvas'

  const { nodes, edges, near } = knowledgeMap(db)
  if (!nodes.size || nodes.size > 5000 || edges.length > 30000) throw Error('size')
  const names = new Map(),
    notes = new Map(),
    canvas = { nodes: [], edges: [] }
  for (const n of nodes.values()) {
    const title = Array.from(label(n.title)).slice(0, 38).join('').trim() || kinds[n.kind]
    names.set(n.id, `${title} — ${key(subject ? 'single:' + n.id : n.id)}`)
  }
  function link(id) {
    return `[[${names.get(id)}|${label(nodes.get(id).title) || kinds[nodes.get(id).kind]}]]`
  }
  const colors = { error: '1', assisted: '3', independent: '4', learning: '5' }
  // Keep the teaching edges. Connect one representative of every local component
  // to its subject, even when it already has several non-group edges.
  const anchors = new Set(),
    positions = new Map(),
    groups = []
  for (const s of db.subjects) {
    if (s.archived) continue
    const root = nodes.get('subject:' + s.id),
      members = [...nodes.values()].filter((n) => n.subject === s.id && n !== root),
      group = [root],
      seen = new Set()
    const incoming = new Set(edges.filter((e) => e.type === 'plan' || e.type === 'direct').map((e) => e.to))
    for (const n of members.sort((a, b) => Number(incoming.has(a.id)) - Number(incoming.has(b.id)))) {
      if (seen.has(n.id)) continue
      anchors.add(n.id)
      const queue = [n]
      seen.add(n.id)
      for (const row of queue) {
        group.push(row)
        for (const e of near.get(row.id)) {
          if (e.type === 'group') continue
          const dest = nodes.get(e.from === row.id ? e.to : e.from)
          if (dest !== root && dest.subject === s.id && !seen.has(dest.id)) {
            seen.add(dest.id)
            queue.push(dest)
          }
        }
      }
    }
    const cols = Math.ceil(Math.sqrt(group.length * 0.68))
    groups.push({ group, cols, width: cols * 440, height: Math.ceil(group.length / cols) * 210 })
  }
  const limit = Math.sqrt(groups.reduce((sum, g) => sum + (g.width + 220) * (g.height + 210), 0) * 1.6)
  let left = 0,
    top = 0,
    height = 0
  for (const g of groups.sort((a, b) => b.height - a.height)) {
    if (left && left + g.width > limit) {
      top += height + 210
      height = 0
      left = 0
    }
    g.group.forEach((n, i) => {
      const row = Math.floor(i / g.cols),
        col = row % 2 ? g.cols - 1 - (i % g.cols) : i % g.cols
      const pos = { x: left + col * 440, y: top + row * 210 }
      positions.set(n.id, pos)
      canvas.nodes.push({
        id: key(n.id),
        type: 'text',
        ...pos,
        width: 340,
        height: 140,
        color: n.kind === 'subject' ? '6' : colors[n.state],
        text: `**${kinds[n.kind]}** · ${states[n.state]}\n\n${link(n.id)}`,
      })
    })
    left += g.width + 220
    height = Math.max(height, g.height)
  }
  for (const n of nodes.values()) {
    const a = [`# ${label(n.title) || kinds[n.kind]}`, `${kinds[n.kind]} · ${states[n.state]}`]
    if (n.section) a.push(block(n.section))
    if (n.date) a.push(n.date)
    if (n.definition) a.push(block(n.definition))
    if (n.origin) a.push('## Источник', block(n.origin.source + ' · ' + n.origin.quote))
    if (n.rating)
      a.push(
        `Вспоминание · ${n.rating.date} · ${['не вспомнил', 'с опорой', 'сам'][n.rating.score]} · следующий срок ${n.rating.next}`,
      )
    if (n.attempts.length)
      a.push(
        `Самостоятельно: ${n.attempts.filter((t) => t.result === 3).length} из ${n.attempts.length}. Ошибок без исправления: ${n.attempts.filter((t) => t.error && !t.fixed).length}.`,
      )
    if (n.kind === 'lesson') {
      const c = db.chats.find((c) => c.id === n.chat)
      a.push(`[[${c.date}-${c.id}|Итог занятия]]`)
    }
    if (n.kind === 'skill')
      for (const t of n.attempts) {
        a.push(
          `### ${t.date} · ${['Не получилось', 'С решением', 'С опорой', 'Самостоятельно'][t.result]}`,
          block(t.task),
        )
        if (t.error) a.push(block((t.fixed ? 'Исправлено: ' : 'Ошибка: ') + t.error))
      }
    if (near.get(n.id).length) a.push('## Связи')
    for (const e of near.get(n.id)) {
      const dest = e.from === n.id ? e.to : e.from
      const why =
        e.type === 'group'
          ? n.kind === 'subject'
            ? kinds[nodes.get(dest).kind]
            : 'Предмет'
          : e.type === 'plan'
            ? e.from === n.id
              ? 'Дальше по плану'
              : 'Раньше по плану'
            : e.type === 'suggested'
              ? 'Возможная связь: ' + e.why
              : e.type === 'manual'
                ? 'Связь вручную: ' + e.why
                : e.why
      a.push('- ' + link(dest) + ' · ' + label(why))
    }
    notes.set(folder + names.get(n.id) + '.md', a.join('\n\n'))
  }
  for (const e of edges) {
    if (e.type === 'group' && !anchors.has(e.to)) continue
    const start = positions.get(e.from),
      end = positions.get(e.to),
      dx = end.x - start.x,
      dy = end.y - start.y
    const [fromSide, toSide] =
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? ['right', 'left']
          : ['left', 'right']
        : dy > 0
          ? ['bottom', 'top']
          : ['top', 'bottom']
    canvas.edges.push({
      id: key(JSON.stringify([e.from, e.to, e.type])),
      fromNode: key(e.from),
      toNode: key(e.to),
      fromSide,
      toSide,
      toEnd: e.type === 'manual' ? 'none' : 'arrow',
      label: label(e.type === 'suggested' ? 'Возможная связь: ' + e.why : e.why),
    })
  }
  notes.set(folder + filename, JSON.stringify(canvas))
  return notes
}
function writeMap(db, subject) {
  const { fingerprint, snapshot } = require('./portable.cjs'),
    root = db.get('folder'),
    state = db.get('portable')
  if (!root || !state?.auto || state.dir !== root || fingerprint(root).key !== state.key)
    throw Error('workspace')
  const files = projections(snapshot(db).personal, subject)
  const report = require('./journal.cjs').writeProjections(root, files)
  const dest = path.basename(root) + '/Знания/Граф'
  const message = report.conflicts.length
    ? `Обновлено: ${report.written}. Пропущено: ${report.conflicts.length}. Проверь права или ручные изменения: ${report.conflicts.slice(0, 2).join(', ')}`
    : `Снимок в ${dest} · заметок: ${files.size - 1}. Изменено файлов: ${report.written}. Открой «${path.basename([...files.keys()].at(-1))}».`
  return { message, files, ok: !report.conflicts.length }
}
function save(db, subject) {
  return writeMap(db, subject).message
}
module.exports = { projections, save }

// Opt-in is specific to this Mac, directory identity and snapshot scope. Never
// infer permission from the presence of a Canvas, including one received by Git.
function settingsKey(root) {
  const st = require('node:fs').lstatSync(root)
  if (!st.isDirectory()) throw Error('directory')
  return 'auto-map:' + key(JSON.stringify([root, st.dev, st.ino]))
}
function scopes(db) {
  return (db.get(settingsKey(db.get('folder'))) || []).map((r) => r.subject)
}
function configure(db, subject, enabled) {
  const root = db.get('folder'),
    setting = settingsKey(root),
    prior = db.get(setting) || []
  if (typeof enabled !== 'boolean' || typeof subject !== 'string') throw Error('choice')
  const rows = prior.filter((r) => r.subject !== subject)
  if (!enabled) {
    db.set(setting, rows)
    return 'Автообновление выключено. Файлы остались в папке.'
  }
  if (prior.length !== rows.length) throw Error('already enabled')
  const { message: result, files, ok } = writeMap(db, subject)
  if (!ok) return result + ' Автообновление не включено.'
  db.set(setting, [...rows, { subject, signature: key(JSON.stringify([...files])) }])
  return 'Автообновление включено. ' + result
}
function refresh(db, root, profile, notify) {
  if (db.get('profile') !== 'personal' || db.get('folder') !== root || db.get('workspace') !== 'folder')
    return
  const setting = settingsKey(root),
    rows = db.get(setting) || []
  let changed = false
  for (const row of rows) {
    if (row.subject && !profile.subjects.some((s) => s.id === row.subject && !s.archived)) continue
    if (!profile.subjects.some((s) => !s.archived)) continue
    const files = projections(profile, row.subject),
      signature = key(JSON.stringify([...files]))
    if (signature === row.signature) continue
    const report = require('./journal.cjs').writeProjections(root, files)
    if (report.conflicts.length) {
      if (!row.paused)
        notify(
          `Карта знаний: пропущено файлов — ${report.conflicts.length}. Проверь ручные правки и доступ к папке.`,
        )
      row.paused = true
    } else {
      delete row.paused
      row.signature = signature
    }
    changed = true
  }
  if (changed) db.set(setting, rows)
}
Object.assign(module.exports, { configure, scopes, refresh })
