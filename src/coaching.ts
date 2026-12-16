import { local, shift, uid, type Chat, type State, type Subject, type Step } from './domain.ts'
import { evidenceRows, type Attempt } from './learning.ts'

export const exercises = {
  recall: ['Вспомнить', 'Попроси объяснить принцип по памяти и привести пример.'],
  redo: [
    'Повторить с нуля',
    'Дай исходную задачу по названию или ссылке. Если нельзя установить условие, попроси его, не выдумывай.',
  ],
  transfer: ['Новый пример', 'Дай другую задачу на тот же принцип, измени ситуацию, не называй подход.'],
  mixed: [
    'Смешанная практика',
    'Дай незнакомую задачу с выбором между несколькими подходами. Название навыка и подсказки не показывай.',
  ],
  error: [
    'Проверка ошибки',
    'Дай короткое упражнение на слабое место без подсказки. После ответа проверь причину ошибки.',
  ],
  retention: ['Проверка спустя время', 'Проверь сохранность навыка на самостоятельном примере без разминки.'],
} as const
export type Kind = keyof typeof exercises
export type Challenge = { kind: Kind; skill: string; task: string; key: string }
export type Change = { stepId: string; key: string; skill: string; at: number }
export type Suggestion = Challenge & {
  subject: string
  day: string
  reason: string
  rows: Attempt[]
  minutes: number
  urgent: boolean
}
export const attemptKey = (a: Attempt) => a.id + ':' + a.result + ':' + Number(!!a.fixed)
const norm = (v: string) => v.trim().toLowerCase()
export function reviews(db: State, s: Subject, day: string, minutes: number) {
  const groups = new Map<string, Attempt[]>()
  for (const a of evidenceRows(db, s)) {
    const key = norm(a.skill)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(a)
  }
  const proposals: Suggestion[] = []
  for (const rows of groups.values()) {
    const a = rows[0],
      skill = a.skill,
      task = a.task,
      key = attemptKey(a)
    if (
      s.steps?.some((t) => t.practice?.key === key) ||
      s.dismissed?.includes(key) ||
      db.chats.some((c) => c.subject === s.id && c.challenge?.key === key && !c.archived)
    )
      continue
    if (
      db.due.some((d) => d.subject === s.id && !d.done && (d.chat === a.chat || norm(d.title) === norm(task)))
    )
      continue
    const previous = rows.slice(1).find((x) => x.date < a.date)
    const repeated =
      !!a.error && !a.fixed && rows.some((b) => b !== a && !b.fixed && norm(b.error) === norm(a.error))
    const days = new Set<string>()
    for (const r of rows) {
      if (r.result !== 3) break
      days.add(r.date)
    }
    const streak = days.size
    const delay =
      a.result < 2 ? 1 : a.result === 2 ? 2 : repeated ? 3 : [5, 10, 21, 45][Math.min(3, streak - 1)]
    const kind: Kind = repeated
      ? 'error'
      : a.result < 3
        ? 'redo'
        : !a.axes.includes(1)
          ? 'recall'
          : streak >= 4
            ? 'retention'
            : streak >= 3
              ? 'mixed'
              : 'transfer'
    const ready = shift(a.date, delay)
    const reason = repeated
      ? 'Та же ошибка встречалась несколько раз. Проверим её на другом примере.'
      : a.result === 0
        ? 'Попытка не удалась. Вернёмся к ней без старого решения.'
        : a.result < 3
          ? 'В прошлый раз была помощь. Теперь попробуем самостоятельно.'
          : previous && streak >= 3
            ? 'Несколько самостоятельных попыток в разные дни. Проверим, сохранился ли навык.'
            : 'Получилось самостоятельно. Проверим принцип в другой ситуации.'
    const actual: Kind = minutes <= 15 && kind !== 'error' && kind !== 'retention' ? 'recall' : kind
    proposals.push({
      key,
      subject: s.id,
      skill,
      task,
      day: ready,
      kind: actual,
      reason: actual !== kind ? 'Для короткой сессии проверим идею по памяти.' : reason,
      rows: rows.slice(0, 4),
      minutes: Math.min(minutes, actual === 'recall' ? 10 : actual === 'error' ? 12 : 25),
      urgent: ready <= day,
    })
  }
  return proposals.sort((a, b) => a.day.localeCompare(b.day) || a.rows[0].result - b.rows[0].result)
}
export function nextReview(db: State, day: string, minutes: number, subject = '') {
  if (db.timer || db.coachOff) return
  const choices = db.subjects
    .filter((s) => !s.archived && (!subject || s.id === subject))
    .flatMap((s) => reviews(db, s, day, minutes))
    .filter((r) => r.urgent)
  return choices.sort((a, b) => a.rows[0].result - b.rows[0].result || a.day.localeCompare(b.day))[0]
}
export function challenge(r: Suggestion, kind = r.kind): Challenge {
  return { key: r.key, skill: r.skill, task: r.task, kind }
}
export function challengePrompt(c: Chat) {
  const q = c.challenge
  if (!q || !Object.hasOwn(exercises, q.kind)) return
  return {
    instruction:
      exercises[q.kind][1] +
      ' Сначала одно задание, никакого разбора до попытки. Самостоятельность оцени только по ответам в этом чате.',
    skill: q.skill,
    original: q.kind === 'redo' ? q.task : undefined,
    avoidRepeating: q.kind === 'transfer' ? q.task : undefined,
  }
}
export function canInsert(s: Subject, r: Suggestion) {
  return s.id === r.subject && !s.change && !s.steps?.some((t) => t.title === practiceTitle(r))
}
export function insertPractice(s: Subject, r: Suggestion, now: number) {
  if (!canInsert(s, r)) return s
  const step: Step = {
    id: uid(),
    practice: challenge(r),
    title: practiceTitle(r),
    track: 'Практика по рекомендации',
    done: false,
  }
  const steps = [...(s.steps || [])],
    at = steps.findIndex((t) => !t.done)
  steps.splice(at < 0 ? steps.length : at, 0, step)
  return { ...s, steps, change: { stepId: step.id, key: r.key, skill: r.skill, at: now } }
}
export const practiceTitle = (r: Suggestion) => `${exercises[r.kind][0]} · ${r.skill}`
export function undoPractice(s: Subject, db: State) {
  const id = s.change?.stepId
  if (
    !id ||
    db.chats.some((c) => c.stepId === id) ||
    s.steps?.some(
      (t) =>
        t.after?.includes(id) ||
        t.graphHint?.links.some((l) => l.id === id) ||
        (t.id === id && (t.done || t.partial)),
    )
  )
    return s
  return { ...s, steps: s.steps?.filter((t) => t.id !== id), change: undefined }
}
export function effectOfChange(db: State, s: Subject) {
  const v = s.change
  if (!v) return ''
  const a = evidenceRows(db, s).find(
    (a) => norm(a.skill) === norm(v.skill) && (a.at ? a.at > v.at : a.date > local(v.at)),
  )
  return !a
    ? 'Пока нет новой проверки.'
    : a.result === 3
      ? 'После изменения была самостоятельная попытка.'
      : 'После изменения самостоятельность ещё не подтверждена.'
}
