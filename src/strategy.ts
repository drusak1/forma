import { shift, uid, type State } from './domain.ts'
import { cycle, periodKey, success, type Journal, type Routine } from './journal.ts'
import { facts } from '../desktop/plan-facts.mjs'
export const kinds = {
  lessons: 'Завершённые уроки',
  minutes: 'Минуты занятий',
  days: 'Дни с занятиями',
  habit: 'Дни главной привычки',
  count: 'Количество вручную',
  level: 'Последний замер',
  check: 'Чек-лист',
  result: 'Разовый результат',
} as const
export type Objective = {
  id: string
  period: string
  title: string
  kind: keyof typeof kinds
  target: number
  area?: string
  unit: string
  weekly?: number
  down?: boolean
  subject?: string
  steps?: { text: string; done?: string }[]
  values?: Record<string, number>
  shared?: boolean
  from?: string
  archived?: boolean
}
export type Milestone = {
  id: string
  month: string
  title: string
  habit: boolean
  done?: boolean
  archived?: boolean
}
export type Review = { decision: 'keep' | 'repeat' | 'stop'; at: string; note: string; until?: string }
export type Wish = {
  id: string
  title: string
  at: string
  category?: string
  price?: string
  url?: string
  note?: string
  favorite?: boolean
  fulfilled?: string
  archived?: boolean
}
export type Strategy = {
  notes?: Record<string, string>
  wishlist?: Wish[]
  areas?: Record<string, string>
  shareYear?: Record<string, boolean>
  goals?: Objective[]
  retros?: Record<string, string>
  months?: Milestone[]
  backlog?: { id: string; title: string; at: string; parked?: boolean }[]
  reviews?: Record<string, Review>
}
export function following(period: string) {
  const q = +period.at(-1)!
  return +period.slice(0, 4) + Number(q === 4) + '-Q' + ((q % 4) + 1)
}
export function carry(g: Objective, id = uid()): Objective | undefined {
  const steps = g.steps?.filter((v) => !v.done).map(({ text }) => ({ text }))
  if (g.kind === 'check' && !steps?.length) return
  return {
    ...g,
    id,
    from: g.id,
    period: following(g.period),
    values: undefined,
    steps,
    target: steps?.length ?? g.target,
    shared: false,
  }
}
export const dueReview = (db: State, date: string) =>
  db.journal?.routines?.find((r) => shift(r.start, 28) <= date && !db.journal?.strategy?.reviews?.[r.start])
export function supported(j: Journal, date: string) {
  return (j.routines || []).filter((r) => {
    const review = j.strategy?.reviews?.[r.start]
    return review?.decision === 'keep' && review.at <= date && (!review.until || review.until > date)
  })
}
export function progress(j: Journal, r: Routine) {
  const rows = Array.from({ length: 28 }, (_, i) => j.days?.[shift(r.start, i)]),
    ratings = rows.flatMap((d) => d?.energy || [])
  return {
    wins: rows.filter((d) => success(d?.habit)).length,
    miss: rows.filter((d) => d?.habit === 'miss').length,
    ease: ratings.length ? (ratings.reduce((a, b) => a + b) / ratings.length).toFixed(1) : '—',
  }
}
export function begin(db: State, date: string, r: Routine): State {
  if (
    cycle(db, date) ||
    dueReview(db, date) ||
    r.start !== date ||
    db.journal?.routines?.some((x) => x.start > date && x.start <= shift(date, 27))
  )
    return db
  return { ...db, journal: { ...db.journal, routines: [r, ...(db.journal?.routines || [])] } }
}
export function decideCycle(
  db: State,
  r: Routine,
  at: string,
  decision: Review['decision'],
  note: string,
): State {
  if (
    shift(r.start, 28) > at ||
    !db.journal?.routines?.some((x) => x.start === r.start) ||
    db.journal.strategy?.reviews?.[r.start] ||
    cycle(db, at)
  )
    return db
  const j = db.journal,
    s = j.strategy
  return {
    ...db,
    journal: {
      ...j,
      routines: decision === 'repeat' ? [{ ...r, start: at }, ...(j.routines || [])] : j.routines,
      strategy: { ...s, reviews: { ...s?.reviews, [r.start]: { at, decision, note } } },
    },
  }
}
export function strategyContext(db: State, date: string) {
  const j = db.journal,
    s = j?.strategy,
    year = date.slice(0, 4),
    quarter = periodKey(date),
    next = following(quarter)
  const years = [year, ...(next.startsWith(year) ? [] : [next.slice(0, 4)])].flatMap((y) =>
    s?.shareYear?.[y] && j?.goals?.[y] ? [{ year: y, goal: j.goals[y] }] : [],
  )
  const goals = s?.goals
    ?.filter((g) => g.shared && !g.archived && [quarter, next].includes(g.period))
    .map((g) => ({
      period: g.period,
      title: g.title,
      target: g.target,
      unit: g.unit,
      actual: g.period === quarter ? facts(db, g, date).actual : null,
    }))
    .slice(0, 20)
  return { years, goals, maintained: j ? supported(j, date).length : 0, reviewDue: !!dueReview(db, date) }
}

export type HabitOption = { title: string; month?: string; cue: string; minimum: string; minutes: number }
type HabitChoice = { id: string; title: string; month?: string; milestone?: string; template?: HabitOption }
export function habitChoices(db: State, templates: HabitOption[]): HabitChoice[] {
  const label = (title: string) => title.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
  const j = db.journal,
    all = (j?.strategy?.months || []).filter((m) => m.habit)
  const rows: HabitChoice[] = all
    .filter((m) => !m.archived && !j?.routines?.some((r) => r.milestone === m.id))
    .map((m) => ({ id: m.id, milestone: m.id, title: m.title, month: m.month }))
  for (const template of templates) {
    const matches = all.filter(
      (m) => label(m.title) === label(template.title) && (!template.month || template.month === m.month),
    )
    if (matches.length) {
      const row = matches.length === 1 && rows.find((r) => r.milestone === matches[0].id)
      if (row && !row.template) row.template = template
      continue
    }
    const id = 'note:' + label(template.title) + ':' + (template.month || '')
    if (!rows.some((r) => r.id === id))
      rows.push({ id, title: template.title, month: template.month, template })
  }
  return rows.sort((a, b) => (a.month || '9999').localeCompare(b.month || '9999'))
}
