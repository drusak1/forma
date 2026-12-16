import { shift, split, type State, type Subject } from './domain.ts'
import { evidenceRows, results } from './learning.ts'
export function period(db: State, s: Subject, start: string, end: string) {
  const within = (d: string) => d >= start && d <= end
  const rows = evidenceRows(db, s).filter((a) => within(a.date))
  const entries = db.entries
    .filter((e) => e.subject === s.id)
    .flatMap(split)
    .filter((e) => within(e.date))
  const count = results.map((_, i) => rows.filter((a) => a.result === i).length)
  const measured = rows.filter((a) => a.axes.includes(1)),
    unassisted = measured.filter((a) => a.result === 3)
  const ms = entries.reduce((n, e) => n + e.ms, 0)
  const bySkill = new Map<string, { n: number; solo: number }>()
  for (const a of measured) {
    const k = a.skill.toLowerCase(),
      v = bySkill.get(k) || { n: 0, solo: 0 }
    v.n++
    if (a.result === 3) v.solo++
    bySkill.set(k, v)
  }
  return {
    start,
    end,
    rows,
    ms,
    count,
    bySkill,
    days: new Set(entries.filter((e) => e.ms).map((e) => e.date)).size,
    independent: unassisted.length,
    total: measured.length,
    open: rows.filter((a) => a.error && !a.fixed).length,
    fixed: rows.filter((a) => a.error && a.fixed).length,
  }
}
export function compare(db: State, s: Subject, day: string, n: number) {
  return [period(db, s, shift(day, 1 - n), day), period(db, s, shift(day, 1 - 2 * n), shift(day, -n))]
}
export function weeklyComparison(db: State, week: string) {
  return db.subjects
    .filter((s) => !s.archived)
    .flatMap((s) => {
      const [now, prior] = compare(db, s, shift(week, 6), 7)
      if (!now.ms && !now.rows.length) return []
      const summary = (r: typeof now) => ({
        minutes: Math.round(r.ms / 60000),
        attempts: r.rows.length,
        soloApplications: r.independent,
        applications: r.total,
        openErrors: r.open,
      })
      return [{ subject: s.name, now: summary(now), previous: summary(prior) }]
    })
}
