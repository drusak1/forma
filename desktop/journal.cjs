// Human-readable projections. Never follow links, replace foreign files, or delete old notes.
const fs = require('node:fs'),
  path = require('node:path'),
  { randomUUID, createHash } = require('node:crypto')
const { ouraLines, ouraBrief } = require('./oura-lines.mjs')
const hash = (s) => createHash('sha256').update(s).digest('hex')
const safe = (x) =>
  String(x || '')
    .replace(/[^\p{L}\p{N} .,!?–—:-]/gu, ' ')
    .trim()
const block = (x) =>
  String(x || '')
    .split(/\r?\n|\r/)
    .map((s) => '    ' + s)
    .join('\n')
const local = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function projections(p, hadQueue = false) {
  const j = p.journal || {},
    notes = new Map(),
    timeline = new Map(),
    skills = [],
    mistakes = [],
    reviews = [],
    times = new Map()
  function add(date, text) {
    const list = timeline.get(date) || []
    list.push(text)
    timeline.set(date, list)
  }
  for (const row of p.entries) {
    let ms = row.ms,
      start = row.start
    while (ms > 0) {
      const date = start === undefined ? row.date : local(start),
        end = new Date(date + 'T00:00:00')
      end.setDate(end.getDate() + 1)
      const part = start === undefined ? ms : Math.min(ms, +end - start)
      if (!(part > 0)) break
      times.set(date, (times.get(date) || 0) + part)
      ms -= part
      if (start !== undefined) start += part
    }
    if (!row.chat) add(row.date, block(row.text))
  }
  for (const s of p.subjects) {
    if (s.archived) continue
    const name = safe(s.name),
      folder = `Занятия/${name.slice(0, 54).replace(/[:.]/g, ' ') || 'Курс'}-${s.id.slice(0, 8)}/sessions`
    for (const c of p.chats.filter(
      (c) => c.subject === s.id && !c.archived && (c.messages.length || c.outcome !== undefined),
    )) {
      const last = c.assessedAt || c.messages.at(-1)?.at,
        date = last ? local(last) : c.date,
        attempts = (s.attempts || []).filter((a) => a.chat === c.id)
      const mins = Math.round(p.entries.filter((e) => e.chat === c.id).reduce((a, e) => a + e.ms, 0) / 60000),
        status = ['Не проверяли', 'Самостоятельно', 'С опорой', 'С решением'][c.outcome] || 'В процессе'
      const key = `${folder}/${c.date}-${c.id}`,
        lines = [
          `# ${name} · ${safe(c.title)}`,
          `${c.date} → ${date} · ${mins} мин · ${status}`,
          block(c.summary || c.interview?.report?.summary || c.progress?.reason),
        ]
      add(date, `- [[${key.split('/').pop()}|${name} · ${safe(c.title)}]] — ${status}`)
      if (attempts.length) lines.push('## Попытки')
      for (const a of attempts) {
        lines.push(
          block(
            a.skill +
              ' · ' +
              ['Не получилось', 'С решением', 'С опорой', 'Самостоятельно'][a.result] +
              ' — ' +
              a.reason,
          ),
        )
        if (a.error) {
          const text = block((a.fixed ? 'Исправлено: ' : 'Ошибка: ') + a.error)
          lines.push(text)
          mistakes.push(`### ${a.date} · ${name} · ${safe(a.skill)}`, text)
        }
      }
      for (const r of p.due.filter((d) => d.chat === c.id && !d.done))
        lines.push(`Повторить ${r.date}: ${safe(r.title)}`)
      notes.set(key + '.md', lines.join('\n\n'))
    }
    for (const c of j.cards || [])
      if (c.subject === s.id)
        skills.push(
          `## ${name} · ${c.section ? safe(c.section) + ' · ' : ''}${safe(c.term)}`,
          block(c.definition),
          ...(c.origin ? [block('Источник: ' + c.origin.source + ' · «' + c.origin.quote + '»')] : []),
        )
    for (const d of p.due)
      if (d.subject === s.id && !d.done) reviews.push(`- ${d.date} · ${name} · ${safe(d.title)}`)
  }
  for (const r of j.ratings || [])
    add(r.date, `- Вспоминание · ${['Не вспомнил', 'С опорой', 'Сам'][r.score]} → ${r.next}`)
  for (const date of new Set([...Object.keys(j.days || {}), ...timeline.keys(), ...times.keys()])) {
    const d = j.days?.[date] || {}
    notes.set(
      `Дневник/${date}.md`,
      [
        `---\ndate: ${date}\nhabit: ${d.habit || ''}\n---`,
        `# ${date}`,
        `Учёба: ${Math.round((times.get(date) || 0) / 60000)} мин` +
          (d.energy ? ` · лёгкость старта: ${d.energy}/5` : ''),
        ...(d.mood || d.vitality
          ? [
              [d.mood && 'Настроение: ' + d.mood + '/5', d.vitality && 'Энергия: ' + d.vitality + '/5']
                .filter(Boolean)
                .join(' · '),
            ]
          : []),
        ...(d.oura
          ? ['## Oura · утренняя сводка', ouraBrief(d.oura, date, j.days), ...ouraLines(d.oura)]
          : []),
        '## Главное',
        block(d.focus),
        '## Дневник',
        block(d.text),
        '## Завтра',
        block(d.tomorrow),
        ...(d.gratitude || d.sleep !== undefined || d.maintenance
          ? [
              '## Вечерний итог',
              block(d.gratitude),
              ...(d.sleep === undefined ? [] : [`Сон: ${d.sleep} ч`]),
              ...Object.entries(d.maintenance || {}).map(
                ([k, v]) =>
                  `- ${safe(j.routines?.find((r) => r.start === k)?.cue) || k} · ${v ? 'да' : 'нет'}`,
              ),
            ]
          : []),
        '## События',
        ...(timeline.get(date) || []),
      ].join('\n\n'),
    )
  }
  const goals = Object.entries(j.goals || {}).map(([k, v]) => `## ${k}\n\n${block(v)}`)
  const rituals = (j.routines || []).map(
    (r) => `## С ${r.start} · ${r.minutes} мин\n\n${block(r.cue + '\nМинимум: ' + r.minimum)}`,
  )
  if (j.goals || j.routines)
    notes.set('Дневник/Фокус.md', ['# Привычки и цели', ...rituals, ...goals].join('\n\n'))
  if (mistakes.length || p.subjects.some((s) => s.attempts))
    notes.set('Знания/Ошибки.md', ['# Журнал ошибок', ...mistakes].join('\n\n'))
  if (j.cards) notes.set('Знания/Понятия.md', ['# Понятия', ...skills].join('\n\n'))
  if (reviews.length || p.due.length || j.ratings || hadQueue)
    notes.set(
      'Повторение/Очередь.md',
      [
        '# Повторения уроков',
        ...reviews,
        '## Вспоминание · ближайшие повторы после оценки',
        ...Array.from(new Map([...(j.ratings || [])].reverse().map((r) => [r.key, r])).values()).map(
          (r) => `- ${r.next} · ${safe(r.title || 'Тема')} · ${['Не вспомнил', 'С опорой', 'Сам'][r.score]}`,
        ),
      ].join('\n'),
    )
  require('./strategy.cjs').projectPlans(p, notes, local(Date.now()), safe, block)
  return notes
}
function exportNotes(root, p, db) {
  const queueDir = path.join(root, 'Повторение')
  let hadQueue = false
  try {
    hadQueue =
      fs.lstatSync(queueDir).isDirectory() && fs.lstatSync(path.join(queueDir, 'Очередь.md')).isFile()
  } catch {}
  const files = projections(p, hadQueue),
    report = writeProjections(root, files)
  if (db) {
    const { remember } = require('./note-review.cjs')
    const skipped = new Set(report.conflicts)
    for (const [file, text] of files) if (!skipped.has(file)) remember(db, root, file, text)
  }
  return report
}
function writeProjections(root, files, reviewed) {
  if (!root || fs.realpathSync(root) !== root) throw Error('folder')
  const conflicts = []
  let written = 0
  for (const [relative, text] of files) {
    try {
      const canvas =
        relative === 'Знания/Граф/Карта знаний.canvas' ||
        /^Знания\/Граф\/Карта — [\p{L}\p{M}\p{N} ()+.,–—-]{1,60} — [a-f0-9]{20}\.canvas$/u.test(relative)
      const parts = relative.split('/'),
        file = parts.pop()
      let dir = root
      if (
        (!canvas && !file.endsWith('.md')) ||
        !file ||
        file === '..' ||
        file === '.' ||
        relative.includes('\\') ||
        parts.some((n) => !n || n === '.' || n === '..')
      )
        throw Error('path')
      for (const part of parts) {
        dir = path.join(dir, part)
        try {
          fs.mkdirSync(dir, { mode: 0o700 })
        } catch (e) {
          if (e.code !== 'EEXIST') throw e
        }
        const st = fs.lstatSync(dir)
        if (!st.isDirectory() || fs.realpathSync(dir).normalize() !== dir.normalize()) throw Error('unsafe')
      }
      const target = path.join(dir, file),
        body = text + '\n',
        tag = `<!-- forma-journal:1 ${hash(body)} -->\n`,
        content = canvas
          ? JSON.stringify({ ...JSON.parse(text), formaChecksum: hash(text) }) + '\n'
          : body + tag
      if (Buffer.byteLength(content) > 4 * 1024 * 1024) throw Error('size')
      function read() {
        let st
        try {
          st = fs.lstatSync(target)
        } catch (e) {
          if (e.code === 'ENOENT') return null
          throw e
        }
        if (!st.isFile() || st.nlink !== 1 || st.size > 4 * 1024 * 1024) throw Error('unsafe')
        return fs.readFileSync(target, 'utf8')
      }
      const prior = read()
      if (reviewed && (canvas || relative !== reviewed.file || prior !== reviewed.raw)) throw Error('changed')
      if (prior === content) continue
      if (prior !== null && !reviewed) {
        if (canvas) {
          const { formaChecksum, ...graph } = JSON.parse(prior)
          if (
            hash(JSON.stringify(graph)) !== formaChecksum ||
            JSON.stringify({ ...graph, formaChecksum }) + '\n' !== prior
          )
            throw Error('changed')
        } else {
          const mark = prior.match(/<!-- forma-journal:1 ([a-f0-9]{64}) -->\n$/)
          if (!mark || hash(prior.slice(0, mark.index)) !== mark[1]) throw Error('changed')
        }
      }
      const tmp = path.join(dir, '.' + randomUUID() + '.tmp')
      try {
        fs.writeFileSync(tmp, content, { mode: 0o600, flag: 'wx' })
        if (prior === null) fs.linkSync(tmp, target)
        else {
          if (read() !== prior) throw Error('changed')
          fs.renameSync(tmp, target)
        }
        written++
      } finally {
        fs.rmSync(tmp, { force: true })
      }
    } catch {
      conflicts.push(relative)
    }
  }
  return { conflicts, written }
}
module.exports = { exportNotes, projections, writeProjections }
