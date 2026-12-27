import { minute, monday, plan, shift, totals, type Entry, type State, type Subject } from './domain.ts'

// A slot reserves a daily target, not a calendar entry or a completed lesson.
export type Slot = { subject: string; day: number; minutes: number }
export type Schedule = { week: string; limits: number[]; slots: Slot[] }
export type Goal = { subject: string; days: number; minutes: number }
export const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
export const weekFor = (db: State, date: string) => db.schedules?.find((w) => w.week === monday(date))
export function goalsFor(db: State, week: string): Goal[] {
  return db.subjects
    .filter((s) => !s.archived)
    .map((s) => {
      const { days, minutes } = plan(s, week)
      return { subject: s.id, days, minutes: minutes || 30 }
    })
}
export function limitsFor(db: State, week: string) {
  return db.schedules?.find((w) => w.week <= week)?.limits.slice() || weekdays.map(() => 90)
}
export function weekFacts(db: State, week: string, entries: Entry[]) {
  const dates = weekdays.map((_, i) => shift(week, i)),
    all = totals(entries)
  const usedMs = dates.map((d) => all[d] || 0)
  const activity = new Map<string, number[]>()
  for (const s of db.subjects.filter((s) => !s.archived)) {
    const by = totals(entries, s.id)
    activity.set(
      s.id,
      dates.map((d) => by[d] || 0),
    )
  }
  const reviews = db.due
    .filter((d) => !d.done && d.date <= dates[6])
    .sort((a, b) => a.date.localeCompare(b.date))
  const available = (subject: string, date: string) => {
    const p = db.journal?.priorities?.[subject]
    return !p || p.mode === 'active' || p.mode === 'focus' || (!!p.until && date > p.until)
  }
  return { dates, usedMs, activity, reviews, available }
}
type Facts = ReturnType<typeof weekFacts>
export function remaining(slot: Slot, facts: Facts) {
  return Math.ceil(remainingMs(slot, facts) / minute)
}
export function remainingMs(slot: Slot, facts: Facts) {
  return Math.max(0, slot.minutes * minute - (facts.activity.get(slot.subject)?.[slot.day] || 0))
}
export function pendingSlots(schedule: Schedule, facts: Facts, today: string) {
  return schedule.slots.filter(
    (t) => facts.activity.has(t.subject) && facts.dates[t.day] >= today && remaining(t, facts) > 0,
  )
}
export function loadMs(schedule: Schedule, facts: Facts, today: string) {
  const result = facts.usedMs.slice()
  for (const slot of pendingSlots(schedule, facts, today)) result[slot.day] += remainingMs(slot, facts)
  return result
}
export function shortages(goals: Goal[], schedule: Schedule, facts: Facts, today: string) {
  const pending = pendingSlots(schedule, facts, today)
  return goals.flatMap((g) => {
    const done = facts.activity.get(g.subject)?.filter((m) => m >= g.minutes * minute).length || 0
    const left =
      g.days - done - pending.filter((t) => t.subject === g.subject && t.minutes >= g.minutes).length
    return left > 0 ? [{ subject: g.subject, days: left }] : []
  })
}
export function suggestWeek(
  week: string,
  today: string,
  goals: Goal[],
  limits: number[],
  facts: Facts,
): Schedule {
  const slots: Slot[] = []
  const used = facts.usedMs.slice()
  const jobs = goals
    .filter((g) => g.days > 0 && g.minutes > 0 && facts.activity.has(g.subject))
    .map((g) => {
      const activity = facts.activity.get(g.subject)!
      const days = activity.flatMap((m, i) => (m >= g.minutes * minute ? [i] : []))
      const due = facts.reviews
        .filter((d) => d.subject === g.subject)
        .map((d) => facts.dates.findIndex((x) => x >= d.date))
      return { g, activity, days, due, placed: 0 }
    })
  // Reserve the least flexible goals first, then spread sessions and favour an open review.
  while (true) {
    const choices = jobs
      .flatMap((job) => {
        const { g, days, activity, due, placed } = job,
          left = g.days - days.length
        if (left <= 0) return []
        const options = facts.dates
          .flatMap((date, i) => {
            const cost = g.minutes * minute - activity[i]
            if (
              !facts.available(g.subject, date) ||
              date < today ||
              days.includes(i) ||
              cost <= 0 ||
              used[i] + cost > limits[i] * minute
            )
              return []
            const gap = Math.min(7, ...days.map((n) => Math.abs(i - n)))
            const review = due.length && i >= due[0] ? 40 - 3 * (i - due[0]) : 0
            const score =
              review +
              (activity[i] ? 25 : 0) +
              Math.min(gap, Math.ceil(7 / g.days)) * 2 -
              (8 * (used[i] + cost)) / (limits[i] * minute) -
              i / 4
            return [{ i, cost, score }]
          })
          .sort((a, b) => b.score - a.score)
        if (!options.length) return []
        return [
          { job, option: options[0], slack: options.length - left, placed, urgent: due.length ? due[0] : 8 },
        ]
      })
      .sort(
        (a, b) =>
          a.slack - b.slack ||
          a.urgent - b.urgent ||
          a.placed - b.placed ||
          b.job.g.minutes - a.job.g.minutes,
      )
    if (!choices.length) break
    const {
      job,
      option: { i, cost },
    } = choices[0]
    slots.push({ subject: job.g.subject, day: i, minutes: job.g.minutes })
    used[i] += cost
    job.days.push(i)
    job.placed++
    if (job.due.length && i >= job.due[0]) job.due.shift()
  }
  return { week, limits: limits.slice(), slots: slots.sort((a, b) => a.day - b.day) }
}
export function saveWeek(db: State, schedule: Schedule, goals: Goal[]): State {
  const { week } = schedule
  const subjects = db.subjects.map((s) => {
    const g = goals.find((g) => g.subject === s.id),
      prior = plan(s, week)
    if (
      s.archived ||
      !g ||
      (prior.week === week && prior.days === g.days && (!g.days || prior.minutes === g.minutes))
    )
      return s
    const plans = [
      ...s.plans.filter((p) => p.week !== week),
      { week, days: g.days, minutes: g.days ? g.minutes : 0 },
    ].sort((a, b) => a.week.localeCompare(b.week))
    return { ...s, plans }
  })
  const schedules = [schedule, ...(db.schedules || []).filter((w) => w.week !== week)]
    .sort((a, b) => b.week.localeCompare(a.week))
    .slice(0, 54)
  return { ...db, subjects, schedules }
}
export function agenda(db: State, date: string, entries: Entry[]) {
  const w = weekFor(db, date)
  if (!w) return []
  const facts = weekFacts(db, w.week, entries)
  return w.slots
    .flatMap((slot) => {
      if (facts.dates[slot.day] !== date) return []
      const course = db.subjects.find((s) => !s.archived && s.id === slot.subject)
      if (!course) return []
      const review = facts.reviews.find((d) => d.subject === course.id && d.date <= date)
      return [{ course, slot, left: remaining(slot, facts), review }]
    })
    .sort(
      (a, b) => Number(!a.left) - Number(!b.left) || Number(!a.review) - Number(!b.review) || a.left - b.left,
    )
}
export function sessionMinutes(left: number, budget: number) {
  return Math.min(240, budget || left, left)
}
export function recentWeek(s: Subject, week: string, today: string, entries: Entry[], final: boolean) {
  const prev = shift(week, -7),
    goal = plan(s, prev),
    actual = totals(entries, s.id)
  const days = weekdays
    .map((_, i) => Math.floor((actual[shift(prev, i)] || 0) / minute))
    .filter((m) => m > 0)
    .sort((a, b) => a - b)
  const count = days.filter((m) => m >= goal.minutes).length
  const median = days[Math.floor(days.length / 2)] || 0
  const shorter = Math.floor(median / 5) * 5
  // Offer a change only from an observed pattern, not a single short session.
  const suggest =
    (week <= monday(today) || final) &&
    goal.days > count &&
    days.length >= 2 &&
    shorter >= 10 &&
    shorter < goal.minutes
      ? shorter
      : undefined
  return { count, days: goal.days, suggest }
}
