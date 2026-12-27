const { weeks, facts } = require('./plan-facts.mjs')
// All paths come from validated numeric periods, never from titles or notes.
function projectPlans(p, notes, today, safe, block) {
  const j = p.journal || {},
    s = j.strategy || {},
    list = s.goals || [],
    months = s.months || [],
    cycles = j.routines || [],
    years = new Set(
      [
        ...Object.keys(s.areas || {}),
        ...Object.keys(s.notes || {}),
        ...Object.keys(j.goals || {}).filter((x) => /^\d{4}(-Q[1-4])?$/.test(x)),
        ...months.map((x) => x.month),
        ...list.map((g) => g.period),
        ...Object.keys(s.retros || {}),
      ].map((k) => k.slice(0, 4)),
    )
  for (const year of years) {
    if (!/^\d{4}$/.test(year)) continue
    const base = `Планы/${year}`,
      map = [`# Карта года · ${year}`, block(j.goals?.[year]), '## Направления', block(s.areas?.[year])],
      road = [`# Дорожная карта · ${year}`, 'Запланировано ≠ начато. Один активный цикл за раз.']
    if (s.notes?.[year]) map.push('## Заметки к плану', block(s.notes[year]))
    for (const m of months
      .filter((x) => x.month.startsWith(year + '-'))
      .sort((a, b) => a.month.localeCompare(b.month))) {
      const r = cycles.find((x) => x.milestone === m.id),
        review = r && s.reviews?.[r.start]
      const state = m.archived
        ? 'архив'
        : !m.habit
          ? m.done
            ? 'готово'
            : 'разовое'
          : !r
            ? 'план'
            : review?.until || review?.decision === 'stop'
              ? 'завершена'
              : review?.decision === 'keep'
                ? 'поддерживается'
                : 'цикл с ' + r.start
      road.push(`- ${m.month} · ${state} · ${safe(m.title)}`)
    }
    if (road.length > 2) {
      notes.set(`Привычки/План ${year}.md`, road.join('\n'))
      map.push(`[[Привычки/План ${year}|Действия по месяцам]]`)
    }
    for (let q = 1; q <= 4; q++) {
      const period = year + '-Q' + q,
        folder = base + '/Q' + q,
        goals = list.filter((g) => g.period === period),
        retros = Object.entries(s.retros || {}).filter(([k]) => k.startsWith(period))
      if (!goals.length && !j.goals?.[period] && !s.notes?.[period] && !retros.length) continue
      map.push(`[[${folder}/План|Q${q}]] · [[${folder}/Трекер|План и факт]] · [[${folder}/Итоги|Итоги]]`)
      const plan = [`# ${period}`, block(j.goals?.[period])],
        summary = [`# Итоги · ${period}`, block(s.retros?.[period])],
        table = [`# План и факт · ${period}`],
        rows = weeks(period).map((w) => [`## ${w.from} — ${w.to}`])
      if (s.notes?.[period]) plan.push('## Заметки к плану', block(s.notes[period]))
      for (const g of goals) {
        const name = safe(g.title),
          unit = safe(g.unit),
          stats = facts(p, g, today),
          sub = p.subjects.find((x) => x.id === g.subject)
        plan.push(
          `## ${g.archived ? 'Архив · ' : ''}${name}`,
          `Цель: ${g.down ? '≤ ' : ''}${g.target} ${unit}${g.weekly ? ' · в неделю ' + g.weekly : ''}${sub ? ' · ' + safe(sub.name) : ''}`,
        )
        for (const step of g.steps || [])
          plan.push(`- [${step.done ? 'x' : ' '}] ${safe(step.text)} ${step.done || ''}`)
        for (const [d, n] of Object.entries(g.values || {}).sort()) plan.push(`- ${d}: ${n} ${unit}`)
        if (g.archived) continue
        if (g.area)
          map.push(
            `- ${safe(g.area)} · Q${q} · ${name}: ${stats.rows[0].from > today ? '—' : (stats.actual ?? '—')} / ${g.target} ${unit}`,
          )
        summary.push(
          `- ${name}: ${stats.rows[0].from > today ? '—' : (stats.actual ?? '—')} / ${g.target} ${unit}`,
        )
        stats.rows.forEach((w, i) =>
          rows[i].push(
            `- ${name}: ${w.actual ?? '—'} ${unit}${g.weekly ? ' · за полную неделю ' + g.weekly : ''}`,
          ),
        )
      }
      weeks(period).forEach(({ from }, i) => {
        table.push(...rows[i])
        const note = s.retros?.[period + '-' + from]
        if (note) table.push(block(note))
      })
      for (const [name, data] of Object.entries({ План: plan, Трекер: table, Итоги: summary }))
        notes.set(`${folder}/${name}.md`, data.join('\n\n'))
    }
    notes.set(`${base}/Карта года.md`, map.join('\n\n'))
  }
  if (s.wishlist) {
    const lines = ['# Вишлист']
    for (const group of ['Хочу', 'Сбылось', 'Архив']) {
      const rows = s.wishlist.filter(
        (w) => (w.fulfilled ? 'Сбылось' : w.archived ? 'Архив' : 'Хочу') === group,
      )
      if (!rows.length) continue
      lines.push('## ' + group)
      for (const w of rows) {
        lines.push('### ' + (w.favorite ? '★ ' : '') + (safe(w.title) || 'Желание'))
        lines.push(
          block(
            [
              w.title,
              w.category,
              w.price,
              w.note,
              w.url,
              'Добавлено: ' + w.at,
              w.fulfilled && 'Сбылось: ' + w.fulfilled,
            ]
              .filter(Boolean)
              .join('\n'),
          ),
        )
      }
    }
    notes.set('Планы/Вишлист.md', lines.join('\n\n'))
  }
  if (s.backlog)
    notes.set(
      'Планы/Backlog.md',
      [
        '# Идеи без обязательств',
        ...s.backlog.map((x) => `- ${x.at} · ${x.parked ? 'Архив · ' : ''}${safe(x.title)}`),
      ].join('\n'),
    )
  if (cycles.length) {
    const history = ['# История циклов'],
      held = ['# Поддерживаемые привычки'],
      open = ['# Цикл и обзор']
    for (const r of cycles) {
      const rev = s.reviews?.[r.start],
        text = `## ${r.start} · ${safe(r.cue)}\n\n${r.minutes} мин · минимум: ${safe(r.minimum)}`
      if (!rev) open.push(text)
      else if (rev.decision === 'keep' && !rev.until) held.push(text)
      history.push(
        text,
        rev
          ? `${rev.at} · ${{ repeat: 'Ещё 28 дней', keep: 'Поддерживать', stop: 'Завершить' }[rev.decision]}${rev.until ? ' · до ' + rev.until : ''}\n\n${block(rev.note)}`
          : 'Без решения',
      )
    }
    for (const [name, data] of Object.entries({ Активная: open, История: history, Поддерживаемые: held }))
      notes.set(`Привычки/${name}.md`, data.join('\n\n'))
  }
}
module.exports = { projectPlans }
