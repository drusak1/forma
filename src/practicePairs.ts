import type { VaultScan } from './platform.ts'
import type { Step } from './domain.ts'
import type { LessonTask } from './lessonDz.ts'
type FileRef = VaultScan['rows'][number]
export type Pair = {
  sheet: FileRef
  theory?: FileRef
  track: string
  step: string
  summary: string
  warning: string
  number: string
}
const leaf = (f: FileRef) => f.name.split('/').pop()!
const problem = /(?:problems?|exercises?|tasks?|задач|упражнени|задани)/iu
const notes = /(?:lectures?|seminar|семинар|лекци)/iu
const banned = /(?:solution|answers?|ответ|решени|разбор|подсказк|hints?|ключи)/iu
function serial(f: FileRef) {
  const n = leaf(f).match(/\d+(?:[-–]\d+)?/g)
  return n?.length === 1 ? n[0].split(/[-–]/).map(Number).join('-') : ''
}
function directory(f: FileRef) {
  return f.name.slice(0, f.name.lastIndexOf('/') + 1)
}
export function pairs(scan: VaultScan, steps: Step[]) {
  const safe = scan.rows.filter(
    (f) => !banned.test(f.name) && !Object.values(f.attached).includes('solution') && !!serial(f),
  )
  const result: Pair[] = []
  for (const sheet of safe) {
    if (!problem.test(leaf(sheet)) || Object.keys(sheet.attached).length) continue
    const number = serial(sheet),
      siblings = safe.filter((f) => directory(f) === directory(sheet)),
      lectures = siblings.filter((f) => notes.test(leaf(f)) && !problem.test(leaf(f)) && serial(f) === number)
    const theory = lectures.length === 1 ? lectures[0] : undefined
    const bound = Object.entries(theory?.attached || {})
      .filter(([, role]) => role === 'theory')
      .map(([id]) => id)
    const tracks = new Set(siblings.flatMap((f) => steps.filter((s) => f.attached[s.id]).map((s) => s.track)))
    const step = bound.length === 1 && steps.some((s) => s.id === bound[0]) ? bound[0] : ''
    result.push({
      sheet,
      theory,
      track: tracks.size === 1 ? [...tracks][0] : '',
      step,
      number,
      summary: '',
      warning: lectures.length > 1 ? 'Несколько одноимённых лекций. Сверь тему.' : '',
    })
  }
  return result
}
const roots = (text: string) =>
  new Set(
    (
      text
        .toLowerCase()
        .replace(/ё/g, 'е')
        .match(/[\p{L}]{4,}/gu) || []
    )
      .filter((t) => !/^(?:семинар|лекци|задач|упражнен|теори|решени|котор|помощ|найти)/.test(t))
      .map((t) => (/[а-я]/.test(t) ? t.slice(0, 5) : t)),
  )
export function describe(row: Pair, steps: Step[], question: string, lecture: string): Pair {
  const warning = [question, lecture].some((v) => {
    const m = v.slice(0, 120).match(/(?:семинар|лекция|seminar|lecture)\s*№?\s*(\d+)/iu)
    return m && Number(m[1]) !== Number(row.number.split('-')[0])
  })
    ? 'Номер внутри PDF отличается от имени файла. Проверь тему.'
    : row.warning
  const key = roots(lecture.slice(0, 380) + ' ' + question.slice(0, 900))
  const head = roots(lecture.slice(0, 115))
  const ranked = steps
    .filter((s) => !row.track || s.track === row.track)
    .map((s) => ({
      id: s.id,
      terms: [...roots(s.title + ' ' + (s.short || ''))].filter((t) => key.has(t)),
    }))
    .map(({ id, terms }) => ({ id, n: terms.length + terms.filter((t) => head.has(t)).length * 0.4 }))
    .sort((a, b) => b.n - a.n)
  const guess = ranked[0]?.n >= 2 && ranked[0].n > (ranked[1]?.n || 0) ? ranked[0].id : ''
  return {
    ...row,
    summary: (lecture || question).replace(/\s+/g, ' ').slice(0, 135),
    warning,
    step: row.step || guess,
  }
}
export function existingGroups(
  rows: LessonTask[],
  steps: Step[],
  tracks: string[],
  include: Set<string> | null = null,
) {
  const ids = new Set(steps.filter((s) => tracks.includes(s.track)).map((s) => s.id))
  return rows
    .map((r) => ({
      ...r,
      links: r.links.filter(
        (l) => ids.has(l.step) && l.available && !l.assigned && (!include || include.has(l.item)),
      ),
    }))
    .filter((r) => r.links.length)
}
