// Use local calendar boundaries, including DST and partial Monday weeks at quarter edges.
const day = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const advance = (date, n) => {
  const d = new Date(date + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return day(d)
}
export function weeks(period) {
  if (!/^\d{4}-Q[1-4]$/.test(period)) throw Error('period')
  const year = +period.slice(0, 4),
    month = (+period.at(-1) - 1) * 3,
    stop = day(new Date(year, month + 3, 1)),
    out = []
  for (let from = day(new Date(year, month, 1)); from < stop;) {
    const sunday = advance(from, (7 - new Date(from + 'T00:00:00').getDay()) % 7),
      to = sunday < stop ? sunday : advance(stop, -1)
    out.push({ from, to })
    from = advance(to, 1)
  }
  return out
}
export function facts(db, g, today) {
  const value = {},
    ok = (id) => !g.subject || id === g.subject,
    add = (t, n) => {
      if (t <= today) value[t] = (value[t] || 0) + n
    }
  if (g.kind === 'lessons')
    for (const c of db.chats) {
      if (ok(c.subject) && !c.archived && !c.interview && c.outcome !== undefined) {
        const at = c.assessedAt ?? c.messages.at(-1)?.at
        add(at ? day(at) : c.date, 1)
      }
    }
  if (['minutes', 'days'].includes(g.kind))
    for (const e of db.entries) {
      if (!ok(e.subject) || e.ms <= 0) continue
      if (e.start === undefined) {
        add(e.date, e.ms / 60000)
        continue
      }
      const stop = e.start + e.ms
      let t = e.start
      while (t < stop) {
        const d = day(t),
          next = Math.min(stop, +new Date(advance(d, 1) + 'T00:00:00'))
        if (!(next > t)) break
        add(d, (next - t) / 60000)
        t = next
      }
    }
  if (g.kind === 'habit')
    for (const [date, d] of Object.entries(db.journal?.days || {}))
      if (['mini', 'full'].includes(d.habit)) add(date, 1)
  if (g.kind === 'check') for (const item of g.steps || []) if (item.done) add(item.done, 1)
  if (['count', 'level', 'result'].includes(g.kind))
    for (const [date, n] of Object.entries(g.values || {})) add(date, n)
  const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
    round = (n) => Math.round(n * 100) / 100
  const measure = (from, to) => {
    const span = entries.filter(([d]) => from <= d && d <= to)
    if (g.kind === 'level') return span.at(-1)?.[1] ?? null
    if (g.kind === 'days') return span.length
    return round(span.reduce((n, [, v]) => n + v, 0))
  }
  const rows = weeks(g.period).map((w) => ({ ...w, actual: w.from > today ? null : measure(w.from, w.to) })),
    actual = measure(rows[0].from, rows.at(-1).to),
    complete = actual !== null && (g.down ? actual <= g.target : actual >= g.target)
  return { actual, complete, rows }
}
