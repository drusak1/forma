import { local, shift, monday, plan, totals, type State, type Entry, type Chat } from './domain.ts'
import { evidenceRows } from './learning.ts'
import { limitsFor, weekFor } from './schedule.ts'

export const marks = { full: 'Обычная', mini: 'Минимум', miss: 'Пропуск', skip: 'Пауза' } as const
export type Mark = keyof typeof marks
export type OuraReport = {
  sleep?: number
  deep?: number
  rem?: number
  sleepScore?: number
  readiness?: number
  efficiency?: number
  hrv?: number
  pulse?: number
  temperature?: number
  activityDay?: string
  activity?: number
  steps?: number
  calories?: number
}
export const sleepHours = (d?: DiaryDay) => d?.sleep ?? (d?.oura?.sleep ? d.oura.sleep / 3600 : undefined)
export function addMorning(db: State, day: string, report: OuraReport) {
  const old = db.journal?.days?.[day]?.oura
  if (
    !Object.keys(report).length ||
    Object.entries(report).every(([k, v]) => old?.[k as keyof OuraReport] === v)
  )
    return db
  return editDay(db, day, { oura: { ...old, ...report } })
}
export type DiaryDay = {
  oura?: OuraReport
  gratitude?: string
  sleep?: number
  maintenance?: Record<string, boolean>
  habit?: Mark
  focus?: string
  text?: string
  tomorrow?: string
  mood?: number
  vitality?: number
  energy?: number // Legacy field: ease of starting the habit, not daily energy.
}
export type Routine = {
  milestone?: string
  start: string
  cue: string
  minimum: string
  minutes: number
  subject?: string
}
export type Priority = { mode: 'active' | 'focus' | 'extra' | 'pause'; until?: string }
export type Concept = {
  origin?: { source: string; quote: string }
  section?: string
  id: string
  subject: string
  chat?: string
  term: string
  definition: string
  date: string
}
export type Rating = {
  chat?: string
  ai?: boolean
  key: string
  title?: string
  date: string
  score: 0 | 1 | 2
  next: string
  stage: number
}
export type Journal = {
  connections?: import('../desktop/knowledge-map.mjs').Connection[]
  strategy?: import('./strategy.ts').Strategy
  days?: Record<string, DiaryDay>
  routines?: Routine[]
  priorities?: Record<string, Priority>
  goals?: Record<string, string>
  cards?: Concept[]
  ratings?: Rating[]
  labUntil?: string
  readUntil?: string
}
export type Approval = { ticket?: string; review?: { ticket: string; keys: string[]; written?: boolean } }
export type Edit = (fn: (d: State) => State, approval?: Approval) => boolean
export const periodKey = (date: string) => date.slice(0, 4) + '-Q' + Math.ceil(+date.slice(5, 7) / 3)
export const when = (c: Chat) =>
  c.assessedAt ? local(c.assessedAt) : c.messages.at(-1)?.at ? local(c.messages.at(-1)!.at!) : c.date
export function cycle(db: State, day: string) {
  return db.journal?.routines?.find((r) => r.start <= day && shift(r.start, 27) >= day)
}
export const success = (m?: Mark) => m === 'full' || m === 'mini'
export function priority(db: State, id: string, date: string) {
  const setting = db.journal?.priorities?.[id]
  return !setting || (setting.until && date > setting.until) ? 'active' : setting.mode
}
export function suggestedState(db: State, date: string) {
  if (!db.journal?.priorities || db.timer) return db
  const subjects = db.subjects.filter((s) => ['active', 'focus'].includes(priority(db, s.id, date)))
  return {
    ...db,
    subjects: subjects.sort(
      (a, b) => Number(priority(db, b.id, date) === 'focus') - Number(priority(db, a.id, date) === 'focus'),
    ),
  }
}
export function dayLoad(db: State, day: string, entries: Entry[]) {
  const week = monday(day),
    weeks = weekFor(db, day),
    limits = limitsFor(db, week),
    all = totals(entries),
    days = limits.map((_, i) => shift(week, i)),
    index = days.indexOf(day)
  const expected =
    weeks?.slots.reduce((a, t) => a + t.minutes, 0) ??
    db.subjects
      .filter((s) => !s.archived && ['active', 'focus'].includes(priority(db, s.id, day)))
      .reduce((a, s) => {
        const g = plan(s, week)
        return a + g.days * g.minutes
      }, 0)
  return {
    actual: all[day] || 0,
    weekly: days.reduce((a, d) => a + (all[d] || 0), 0),
    expected,
    limit: limits[index],
    budget: limits.reduce((a, n) => a + n, 0),
    planned: weeks?.slots.filter((t) => t.day === index).reduce((a, t) => a + t.minutes, 0),
    days,
  }
}
export const intervals = [1, 3, 7, 21, 60]
export type Prompt = {
  key: string
  subject: string
  title: string
  question: string
  answer: string
  date: string
  chat?: string
  weak: boolean
  stage: number
}
// Do not award mastery or finish a full lesson/review from a self-rating.
export function recall(db: State, day: string) {
  const log = db.journal?.ratings || [],
    latest = new Map<string, Rating>()
  for (const row of log) if (!latest.has(row.key)) latest.set(row.key, row)
  const options: Prompt[] = []
  for (const s of db.subjects) {
    if (s.archived || ['pause', 'extra'].includes(priority(db, s.id, day))) continue
    const seen = new Set<string>()
    function add(
      id: string,
      title: string,
      question: string,
      answer: string,
      date: string,
      weak: boolean,
      chat?: string,
    ) {
      const label = title.trim().toLowerCase()
      if (!label || seen.has(label)) return
      seen.add(label)
      const key = s.id + ':' + id,
        last = latest.get(key),
        reset = !last || last.date < date
      const due = reset ? shift(date, 1) : last.next
      if (due > day) return
      options.push({
        key,
        subject: s.id,
        title,
        question,
        answer,
        date: due,
        chat,
        weak: reset ? weak : last.score < 2,
        stage: reset ? 0 : last.stage,
      })
    }
    const attempts = evidenceRows(db, s),
      used = new Set<string>()
    const finished = new Set(
      db.chats
        .filter((c) => c.subject === s.id && !c.archived && !c.interview && c.outcome !== undefined)
        .map((c) => c.id),
    )
    const mistakes = new Map<string, (typeof attempts)[number]>()
    for (const row of attempts) {
      const label = row.skill.trim().toLowerCase()
      if (
        finished.has(row.chat) &&
        !row.fixed &&
        (row.error || row.result < 3) &&
        row.date < day &&
        (!mistakes.has(label) || mistakes.get(label)!.date < row.date)
      )
        mistakes.set(label, row)
    }
    for (const card of db.journal?.cards || []) {
      if (card.subject !== s.id) continue
      const label = card.term.trim().toLowerCase(),
        mistake = mistakes.get(label),
        last = latest.get(s.id + ':' + card.id),
        practice = latest.get(s.id + ':skill:' + label)
      if (
        mistake &&
        card.date < day &&
        (!last || last.date < mistake.date) &&
        (!practice || practice.date < mistake.date)
      ) {
        add(
          card.id,
          card.term,
          `Как ты решишь похожую задачу с нуля? Обоснуй первый шаг. Пример: ${mistake.task}`,
          [mistake.reason, mistake.error, card.definition].filter(Boolean).join('\n'),
          mistake.date,
          true,
          mistake.chat,
        )
        continue
      }
      add(
        card.id,
        card.term,
        'Как ты объяснишь это своими словами? Приведи пример.',
        card.definition,
        card.date,
        false,
        card.chat,
      )
    }
    for (const c of db.chats
      .filter((c) => c.subject === s.id && !c.archived && !c.interview && c.outcome !== undefined)
      .sort((a, b) => when(b).localeCompare(when(a)))) {
      const rows = attempts.filter((a) => a.chat === c.id)
      for (const a of rows) {
        const label = a.skill.trim().toLowerCase()
        if (used.has(label)) continue
        used.add(label)
        add(
          'skill:' + label,
          a.skill,
          `Как ты решишь похожую задачу с нуля? Обоснуй первый шаг. Пример: ${a.task}`,
          [a.reason, a.error && !a.fixed ? 'На что обратить внимание: ' + a.error : '']
            .filter(Boolean)
            .join('\n'),
          when(c),
          a.result < 3 && !a.fixed,
          c.id,
        )
      }
      if (!rows.length && c.summary?.trim())
        add(
          c.id,
          c.title,
          'Вспомни главный принцип и приведи новый пример.',
          c.summary,
          when(c),
          c.outcome !== 1,
          c.id,
        )
    }
  }
  const done = log.filter((r) => r.date === day),
    covered = new Set(done.map((r) => r.key.split(':')[0])),
    picked: Prompt[] = []
  const sorted = options.sort((a, b) => Number(b.weak) - Number(a.weak) || a.date.localeCompare(b.date))
  while (sorted.length && picked.length + done.length < 3) {
    const i = sorted.findIndex((t) => !covered.has(t.subject)),
      item = sorted.splice(Math.max(0, i), 1)[0]
    picked.push(item)
    covered.add(item.subject)
  }
  return { picked, count: done.length, available: options.length }
}
export function rate(db: State, day: string, item: Prompt, score: Rating['score'], ai = false): State {
  const current = recall(db, day).picked.find((x) => x.key === item.key)
  if (
    !current ||
    current.answer !== item.answer ||
    current.chat !== item.chat ||
    current.stage !== item.stage ||
    current.question !== item.question
  )
    return db
  const stage =
    score === 2
      ? Math.min(intervals.length - 1, current.stage + 1)
      : score === 1
        ? Math.max(0, current.stage - 1)
        : 0
  const row = {
    key: item.key,
    ...(item.chat ? { chat: item.chat } : {}),
    ...(ai ? { ai: true } : {}),
    title: item.title.slice(0, 300),
    score,
    date: day,
    next: shift(day, intervals[stage]),
    stage,
  }
  return { ...db, journal: { ...db.journal, ratings: [row, ...(db.journal?.ratings || [])] } }
}
export function editDay(db: State, date: string, patch: DiaryDay): State {
  const j = db.journal
  return { ...db, journal: { ...j, days: { ...j?.days, [date]: { ...j?.days?.[date], ...patch } } } }
}
