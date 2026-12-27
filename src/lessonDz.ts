import { uid, type Subject } from './domain.ts'
import type { HomeworkFile, Homework } from './homework.ts'
export type Link = {
  step: string
  number: number
  title: string
  item: string
  theory?: string
  assigned: boolean
  available: boolean
}
export type LessonTask = { name: string; label: string; links: Link[] }
export type DzDraft = {
  type: 'lessons'
  subject: string
  due: string
  filter: string
  ambiguous: boolean
  vault?: boolean
  list?: boolean
  prompt?: string
  setFiles?: string[]
}
export function lessonRequest(q: string, subject: string, due: string, follow = false): DzDraft | undefined {
  const home = /(?:^|\s)(?:д\s*\/?\s*з|домаш|домашн|homework)/iu.test(q),
    pdf = /(?:pdf|пдф|файл|задачник|материал|problems?|lec(?:tu|ut)re|семинар)/iu.test(q),
    lessons = /(?:урок|темам|занятиям|лекци|семинар|задачник|problems?|lec(?:tu|ut)re)/iu.test(q)
  const vault =
    /(?:obsidian|обсиди|обсидан)/iu.test(q) &&
    (home || (lessons && (pdf || /упражнен|задач|задани|практик|exercises?|tasks?/iu.test(q)))) &&
    !/(?:книг|стать[ия])/iu.test(q)
  const list =
    /(?:подборк|чек.?лист|спис(?:ок|к)|ссылк|\d+\s*(?:задач|упражнен)|разнес|распредел|разлож)/iu.test(q) &&
    !pdf
  if (!vault && !((home && (lessons || pdf || list)) || (list && lessons) || (lessons && pdf) || follow))
    return
  const nums = q.match(
    /(?:урок(?:а[мх]?|и|ов|у)?|тем(?:ы|ам)?|заняти[яй]|тем[ау])\s*(?:с\s*)?№?\s*(\d+(?:\s*(?:[-–—,]|по|и)\s*\d+)*)/iu,
  )?.[1]
  const file = q.match(
    /(?:seminar|лекци[яию]|семинар|lecture|lecutre|problems?)[ _-]*№?\s*(\d+(?:[-–]\d+)?)/iu,
  )?.[1]
  const ambiguous = !nums && !file && /\d+\s*[-–—]\s*\d+/.test(q)
  return {
    type: 'lessons',
    vault,
    list: !vault && (list || (!pdf && !nums && !follow)),
    prompt: q,
    subject,
    due,
    filter: nums?.replace(/по/gi, '-').replace(/и/g, ',') || (file ? 'pdf:' + file : ''),
    ambiguous,
  }
}
export function matchesLesson(row: LessonTask, link: Link, raw: string) {
  const term = raw.trim().toLowerCase()
  if (!term) return true
  if (term.startsWith('pdf:')) {
    const number = term.slice(4).replace('–', '-')
    return [row.name, link.theory || ''].some(
      (name) =>
        name
          .match(/\d+(?:-\d+)?/)?.[0]
          .split('-')
          .includes(number) || name.match(/\d+(?:-\d+)?/)?.[0] === number,
    )
  }
  if (/^[\d\s,–—-]+$/.test(term))
    return term.split(',').some((part) => {
      const [a, b = a] = part.trim().split(/[-–—]/).map(Number)
      return link.number >= a && link.number <= b
    })
  return [row.name, link.theory, link.title].join(' ').toLowerCase().includes(term)
}
export function withLessonTasks(s: Subject, groups: LessonTask[], files: HomeworkFile[], due: string) {
  if (groups.length !== files.length || !groups.length) throw Error('files')
  const tasks = groups.map((g, i): Homework => {
    const refs = g.links.map((l) => l.step)
    if (!refs.length || g.name !== files[i].name || refs.some((id) => !s.steps?.some((t) => t.id === id)))
      throw Error('stale')
    return {
      id: uid(),
      text: `Решить задачи · ${g.label}`,
      lessonIds: refs,
      source: 'teacher',
      due: due || undefined,
      files: [files[i]],
      done: false,
      created: Date.now(),
    }
  })
  return { ...s, homework: [...tasks, ...(s.homework || [])] }
}
