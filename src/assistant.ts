import { priority } from './journal.ts'
import { lessonRequest, type DzDraft } from './lessonDz.ts'
import { minute, monday, plan, shift, uid, type Entry, type State, type Subject } from './domain.ts'
import {
  limitsFor,
  loadMs,
  shortages,
  remainingMs,
  saveWeek,
  weekFacts,
  weekFor,
  type Schedule,
} from './schedule.ts'
import { quickDue, validDate } from './homework.ts'
import type { Article } from './research.ts'
export type LibraryRow = {
  token: string
  kind: 'book' | 'article'
  path: string
  url?: string
  hash?: string
  title: string
  bytes?: number
  count?: number
  bookOnly?: boolean
  done: boolean
}
export type LibraryScan = {
  folder: string
  id: string
  rows: LibraryRow[]
  duplicates: number
  skipped: number
  limited: boolean
}
export function libraryItems(rows: LibraryRow[]): { book: boolean; item: Article }[] {
  return rows.map((r) => ({
    book: r.kind === 'book',
    item: {
      id: uid(),
      title: r.title,
      authors: '',
      pdf: !!r.hash,
      ...(r.hash ? { pdfHash: r.hash } : { webOnly: true as const, url: r.url }),
      index: 0,
      history: [],
      read: [],
      sections: Array.from({ length: r.count || 1 }, (_, i) => ({ page: i + 1, text: '' })),
      ...(r.done ? { finished: true } : {}),
    },
  }))
}
export function imported(d: State, items: ReturnType<typeof libraryItems>): State {
  return {
    ...d,
    readerBooks: [...(d.readerBooks || []), ...items.filter((x) => x.book).map((x) => x.item)],
    looseArticles: [...(d.looseArticles || []), ...items.filter((x) => !x.book).map((x) => x.item)],
  }
}
export type Slots = {
  type: 'calendar'
  subject: string
  days: number
  minutes: number
  weeks: number
  start: string
  preferred: number[]
}
export type Task = { type: 'homework'; subject: string; text: string; due: string }
export type Intent =
  DzDraft | Slots | Task | { type: 'sync'; hint: string } | { type: 'ask'; message: string }
const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .match(/[\p{L}\d]+/gu) || []
// Compare complete words first. Only soften Russian endings for subject lookup,
// never for dates, instructions or stored subject names.
function stem(word: string) {
  const base = word.replace(
    /(?:иями|ами|ями|ому|ему|ого|его|ым|им|ой|ей|ом|ем|ий|ый|ая|яя|ую|юю|ам|ям|ах|ях|ов|ев|а|е|и|ы|у|ю|я)$/u,
    '',
  )
  return base.length >= 4 ? base : word
}
export function matchSubject(subjects: Subject[], q: string) {
  const words = tokens(q)
  const scores = subjects
    .map((s) => {
      const names = tokens(s.name).filter((a) => a.length >= 2)
      let score = 0
      for (const a of names) {
        const root = stem(a)
        if (words.includes(a)) score += 3
        else if (words.some((w) => stem(w) === root)) score += 2
        else if (words.some((w) => w.length >= 4 && a.startsWith(w))) score++
      }
      return { id: s.id, score, names }
    })
    .filter((x) => x.score)
  // Shared terms alone do not identify a course. A unique extra qualifier can disambiguate it.
  const hits = scores.filter(
    (a) =>
      !scores.some(
        (b) =>
          a.score < b.score &&
          a.names
            .filter((n) => words.some((w) => stem(w) === stem(n) || (w.length >= 4 && n.startsWith(w))))
            .every((n) => b.names.includes(n)),
      ),
  )
  return hits.length === 1 ? hits[0].id : ''
}
const days = ['понедельник', 'вторник', 'сред', 'четверг', 'пятниц', 'суббот', 'воскресен']
const ask = (message: string): Intent => ({ type: 'ask', message })
export function folderHint(value: string) {
  const vault = value.match(/obsidian:\/\/open\?[^\s]+/i)?.[0]
  if (vault) return vault
  const file = value.match(/(?:^|\s)(file:\/\/[^\s]+|\/[^\n]+)/)?.[1]?.trim()
  if (!file) return ''
  try {
    if (file.startsWith('/')) return file
    const u = new URL(file)
    return !u.host ? decodeURIComponent(u.pathname) : ''
  } catch {
    return ''
  }
}
export function request(text: string, db: State, today: string, attached = false, prior?: Intent): Intent {
  const subjects = db.subjects.filter((s) => !s.archived),
    q = text.trim(),
    head = q.split('\n')[0],
    l = head.toLowerCase(),
    named = matchSubject(subjects, head),
    subject =
      named ||
      (subjects.length === 1 &&
      !/(?:^|\s)(?:по|для)\s+(?!(?:урокам|темам|занятиям|уроков|урока|плану|тем|задач|занятий)(?=\s|$))\p{L}{2,}/iu.test(
        head,
      )
        ? subjects[0].id
        : '')
  const hw = /(?:^|\s)(?:д\/?з|домашк[ауи]|домашн\S*\s+задани\S*|homework)(?=\s|:|$)\s*:?\s*/i.exec(q)
  const newAction =
    !!hw ||
    /(?:календар|расписани|недел|минут|^\s*(?:добавь|запиши|запланируй|создай|распредели|назначь|хочу|поставь)\s)/iu.test(
      head,
    )
  if (
    !attached &&
    !hw &&
    !lessonRequest(head, '', '')?.vault &&
    (/(?:obsidian|обсиди|синк|синхрон|импорт.*(?:книг|стат))/.test(l) || !!folderHint(head))
  )
    return { type: 'sync', hint: folderHint(head) }
  if (newAction && !(prior?.type === 'calendar' && !hw && !named && /^(?:лучше|давай|по|на|\d)/iu.test(head)))
    prior = undefined
  const qualifier = /^(?:(?:а|теперь|нет|тогда)[, ]+)*(?:по|для|из|предмет)\s+/iu.test(head)
  if (qualifier && !named && prior && 'subject' in prior && !/\d+\s*(?:мин|час|раз)/iu.test(head))
    return { ...prior, subject: '' }
  if (!attached) {
    const last = prior?.type === 'lessons' ? prior : undefined
    const follow =
      !!last && ((!!named && q.length < 60) || /(?:урок|тем[ыа]|семинар|задач|\d+\s*[-–]\s*\d+)/iu.test(head))
    const context = prior && 'subject' in prior ? prior : undefined
    const matched = lessonRequest(
      head,
      named || context?.subject || subject,
      quickDue(head, today) ||
        (context && 'due' in context && (!named || context.subject === named) ? context.due : '') ||
        '',
      follow,
    )
    if (matched) {
      const same = last && (!named || !last.subject || last.subject === named)
      const keepList = !!last?.list && !matched.filter && !/pdf|пдф|файл|материал/iu.test(head)
      return {
        ...matched,
        vault: matched.vault || !!(last?.vault && same && follow),
        prompt: keepList ? last.prompt : q,
        setFiles: keepList ? last.setFiles : undefined,
        list: matched.list || keepList,
        filter: matched.filter || (same && !matched.ambiguous ? last.filter : ''),
      }
    }
  }
  if (prior?.type === 'homework' && named && q.length < 60 && !attached)
    return {
      ...prior,
      subject: named,
      due: quickDue(head, today) || (named === prior.subject ? prior.due : ''),
    }
  if (attached || hw || (prior?.type === 'homework' && /^(?:по |для |к |на |до |завтра|сегодня)/i.test(q))) {
    const body = hw ? q.slice(hw.index + hw[0].length).trim() : prior?.type === 'homework' ? prior.text : q
    const parts = body.match(/(?:^|\s)(\d{1,3}(?:\s*[-–—,]\s*\d{1,3}){2,})(?!\d)/)?.[1]
    let desc = body
    if (parts && !/\d{4}-\d\d-\d\d/.test(parts)) {
      const nums = parts.split(/\s*[-–—,]\s*/)
      const extra = body.replace(parts, '').trim()
      if (nums.length <= 50) desc = nums.map((n) => 'Задание ' + n + (extra ? ' · ' + extra : '')).join('\n')
    }
    return {
      type: 'homework',
      subject: subject || (prior?.type === 'homework' ? prior.subject : ''),
      due: quickDue(text, today) || (prior?.type === 'homework' ? prior.due : ''),
      text: desc,
    }
  }
  const freq = l.match(/(\d{1,2})\s*(?:раз|дн|занят|урок|трениров|р\/н)/),
    duration = l.match(/(\d+)\s*(мин|час|ч(?=\s|$))/),
    period = l.match(/(?:на |следующие )(\d+)\s*недел/)
  const preferred = days.flatMap((name, i) =>
    tokens(l).some((w) => w.startsWith(name) || w === ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'][i])
      ? [i]
      : [],
  )
  const old = prior?.type === 'calendar' ? prior : undefined
  if (freq || preferred.length || /расписани|календар|недел/.test(l) || (old && (duration || subject))) {
    const course = subject || old?.subject || '',
      s = subjects.find((s) => s.id === course),
      first = monday(today),
      n = Number(freq?.[1] || preferred.length || old?.days || 0),
      minutes = duration
        ? Number(duration[1]) * (duration[2].startsWith('ч') ? 60 : 1)
        : old?.minutes || (s ? plan(s, today).minutes : 0) || 30
    if ((freq && n === 0) || n > 7 || minutes > 1440 || minutes < 1 || Number(period?.[1]) > 12)
      return ask('Укажи от 1 до 7 дней, длительность до 1440 минут и период до 12 недель.')
    const next = /следующ\S* недел/.test(l) || (!/эт\S* недел/.test(l) && shift(first, 7 - n) < today)
    return {
      type: 'calendar',
      subject: course,
      days: n || 3,
      minutes,
      weeks: Number(period?.[1] || old?.weeks || 4),
      start: old && !/следующ|эт\S* недел/.test(l) ? old.start : shift(first, next ? 7 : 0),
      preferred: preferred.length ? preferred : old?.preferred || [],
    }
  }
  return ask(
    'Что нужно сделать? Напиши, например, «ДЗ по польскому: Reading и Writing», «алго 4 раза в неделю по 45 минут» или «синк Obsidian».',
  )
}
export function propose(db: State, today: string, entries: Entry[], v: Slots) {
  const weeks: {
    schedule: Schedule
    added: number[]
    extended: number[]
    done: number[]
    missing: number
  }[] = []
  if (
    !db.subjects.some((s) => !s.archived && s.id === v.subject) ||
    ![v.days, v.minutes, v.weeks].every(Number.isInteger) ||
    v.days < 1 ||
    v.days > 7 ||
    v.minutes < 1 ||
    v.minutes > 1440 ||
    v.weeks < 1 ||
    v.weeks > 12 ||
    !validDate(v.start) ||
    monday(v.start) !== v.start ||
    v.start < monday(today)
  )
    return []
  for (let k = 0; k < v.weeks; k++) {
    const week = shift(v.start, 7 * k),
      prior = weekFor(db, week),
      facts = weekFacts(db, week, entries),
      limits = prior?.limits || limitsFor(db, week),
      slots = [...(prior?.slots || [])],
      schedule = { week, limits, slots },
      load = loadMs(schedule, facts, today),
      times = facts.activity.get(v.subject)!,
      done = times.flatMap((t, i) => (t >= v.minutes * minute ? [i] : [])),
      occupied = new Set([
        ...done,
        ...slots
          .filter((t) => t.subject === v.subject && t.minutes >= v.minutes && facts.dates[t.day] >= today)
          .map((t) => t.day),
      ]),
      added: number[] = [],
      extended: number[] = []
    while (occupied.size < v.days) {
      const candidates = limits
        .flatMap((limit, i) => {
          const old = slots.find((t) => t.subject === v.subject && t.day === i)
          const cost = v.minutes * minute - times[i] - (old ? remainingMs(old, facts) : 0)
          if (
            facts.dates[i] < today ||
            priority(db, v.subject, facts.dates[i]) === 'pause' ||
            occupied.has(i) ||
            cost <= 0 ||
            load[i] + cost > limit * minute ||
            (v.preferred.length && !v.preferred.includes(i))
          )
            return []
          const gap = Math.min(7, ...[...occupied].map((j) => Math.min(Math.abs(i - j), 7 - Math.abs(i - j))))
          return [
            {
              i,
              score:
                (old ? 100 : 0) +
                Math.min(gap, Math.ceil(7 / v.days)) * 2 -
                load[i] / minute / 1440 -
                i / 1000,
            },
          ]
        })
        .sort((a, b) => b.score - a.score)
      if (!candidates.length) break
      const day = candidates[0].i
      occupied.add(day)
      const pos = slots.findIndex((t) => t.subject === v.subject && t.day === day)
      if (pos >= 0) {
        extended.push(day)
        slots[pos] = { ...slots[pos], minutes: v.minutes }
        continue
      }
      added.push(day)
      slots.push({ subject: v.subject, day, minutes: v.minutes })
    }
    weeks.push({
      schedule,
      added: added.sort((a, b) => a - b),
      done,
      extended,
      missing: shortages([v], schedule, facts, today)[0]?.days || 0,
    })
  }
  return weeks
}
export function commitWeeks(db: State, v: Slots, proposals: ReturnType<typeof propose>) {
  const goal = { subject: v.subject, days: v.days, minutes: v.minutes }
  let next = db
  for (const [i, w] of proposals.entries()) {
    if (!w.added.length && !w.extended.length && i) continue
    if (!weekFor(next, w.schedule.week) && (next.schedules?.length || 0) >= 54)
      throw Error('Сохранено уже 54 недели. Уменьши период.')
    next = saveWeek(next, w.schedule, i === 0 ? [goal] : [])
  }
  return next
}
export function interpret(answer: string, db: State, today: string): Intent {
  const raw = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/gi, ''))
  if (raw.type === 'sync') return { type: 'sync', hint: '' }
  const id = db.subjects.find((s) => !s.archived && s.id === raw.subject)?.id || ''
  if (raw.type === 'homework' && typeof raw.text === 'string' && raw.text.trim() && raw.text.length <= 6000)
    return { type: 'homework', text: raw.text, subject: id, due: validDate(raw.due) ? raw.due : '' }
  if (raw.type === 'calendar' && Number.isInteger(raw.days) && raw.days >= 1 && raw.days <= 7) {
    const first = monday(today)
    return {
      type: 'calendar',
      subject: id,
      days: raw.days,
      minutes: Number.isInteger(raw.minutes) && raw.minutes > 0 && raw.minutes <= 1440 ? raw.minutes : 30,
      weeks: Number.isInteger(raw.weeks) && raw.weeks > 0 && raw.weeks <= 12 ? raw.weeks : 4,
      start: shift(first, raw.next || shift(first, 7 - raw.days) < today ? 7 : 0),
      preferred: [],
    }
  }
  return ask('Не понял задачу. Уточни предмет и действие или выбери пример.')
}
