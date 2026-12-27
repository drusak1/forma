import type { State, Subject } from './domain.ts'
import type { Proposal, Turn } from './operator.ts'
export function focusFor(s: Subject, lessons: number[]) {
  const steps = lessons.map((n) => s.steps?.[n - 1])
  if (!steps.length || steps.length > 500 || steps.some((t) => !t) || new Set(lessons).size !== steps.length)
    throw Error('Проверь номера уроков: пропуски в плане или повтор.')
  const ids = steps.map((t) => t!.id)
  const summary =
    `План · ${s.name} · тем: ${ids.length}\n` +
    steps.map((t, i) => `${lessons[i]} · ${t!.title}`).join('\n') +
    '\nМеняется подбор и порядок занятий, не нумерация, прогресс, календарь или ДЗ.'
  return { ids, summary }
}
// Recover only explicit lesson ranges at the start of cells in a structured plan. Never parse exercise numbers in prose.
export function recoverPlan(db: State, turns: Turn[]): Proposal | undefined {
  const index = turns.findLastIndex((t) => t.a.includes('|') && /(этап|урок|тема|план)/iu.test(t.a))
  if (
    index < 0 ||
    turns.slice(index + 1).some((t) => /Проект отклонён|Сохранено и проверено|отменён/.test(t.a))
  )
    return
  const rows = turns[index].a.split('\n').filter((l) => l.trim().startsWith('|'))
  const lessons: number[] = []
  for (const row of rows) {
    for (const cell of row.split('|').slice(2)) {
      const m = cell
        .replaceAll('*', '')
        .trim()
        .match(/^(?:урок[иа]?\s*)?(\d{1,3})(?:[–—-](\d{1,3}))?\s*:/iu)
      if (!m) continue
      const [a, b] = [Number(m[1]), Number(m[2] || m[1])]
      if (!a || b < a || b > 500) return
      for (let n = a; n <= b; n++) lessons.push(n)
    }
  }
  if (lessons.length < 2) return
  const context = turns
    .slice(0, index + 1)
    .map((t) => t.q + ' ' + t.a)
    .join('\n')
    .toLowerCase()
  const candidates = db.subjects.filter(
    (s) =>
      !s.archived &&
      s.steps?.length &&
      context.includes(s.name.toLowerCase()) &&
      Math.max(...lessons) <= s.steps.length,
  )
  if (candidates.length !== 1) return
  const s = candidates[0]
  if (new Set(lessons).size !== lessons.length) return
  const { ids, summary } = focusFor(s, lessons)
  if (JSON.stringify(s.focus) === JSON.stringify(ids)) return
  return {
    auto: false,
    where: 'План обучения',
    course: s.id,
    summary,
    update(current) {
      const target = current.subjects.find((x) => x.id === s.id && !x.archived)
      if (
        !target ||
        JSON.stringify(target.steps) !== JSON.stringify(s.steps) ||
        JSON.stringify(target.focus) !== JSON.stringify(s.focus)
      )
        throw Error('План изменился. Открой его заново.')
      return { ...current, subjects: current.subjects.map((x) => (x === target ? { ...x, focus: ids } : x)) }
    },
  }
}
