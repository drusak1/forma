import { blank, local, minute, shift, uid, type State } from './domain.ts'
export type Model = { slug: string; name: string }
export type Backup = {
  key: string
  empty: boolean
  enabled: boolean
  canSave: boolean
  local: number
  undo?: number
  at?: number
  subjects?: string[]
  chats?: number
  entries?: number
  source?: string
  degraded?: boolean
}
export type Startup = {
  dir?: string
  local: string[]
  localChats: number
  message?: string
  error?: string
  empty?: boolean
  subjects?: string[]
  chats?: number
  source?: string
  at?: number
  key?: string
  same?: boolean
}
export type ShelfItem = Omit<import('./domain.ts').Reading, 'body'> & { unavailable?: boolean }
export type Sources = {
  folder?: string
  count?: number
  skipped?: number
  folderError?: string
  file?: string
  link?: string
  at?: number
  length?: number
  error?: string
}
export type Reply = {
  picked?: { ticket: string; label: string; count?: number; length?: number; skipped?: number }
  sources?: Sources
  items?: ShelfItem[]
  generator?: Model & { effort: string }
  lesson?: {
    warnings?: string[]
    title: string
    intro: string
    sections: { title: string; text: string; lab?: { type: string; prompt?: string } }[]
    steps: string[]
    quiz: { question: string }[]
  }
  startup?: Startup
  backup?: Backup
  restored?: boolean
  undo?: number
  error?: string
  dir?: string
  connected?: boolean
  models?: Model[]
  answer?: string
  value?: string | null
  conflict?: boolean
  revoked?: boolean
}
declare global {
  interface Window {
    forma?: {
      state: (key: string, data?: unknown) => { value: unknown; error?: boolean }
      action: (task: string, data?: unknown) => Promise<Reply>
      onBackupWarning: (f: (message: string) => void) => void
      onProgress: (cb: (size: number) => void) => () => void
      onPause: (f: () => void) => void
    }
  }
}
export const desktop = !!window.forma
export function read<T>(key: string): T | null {
  if (window.forma) {
    const result = window.forma.state(key)
    if (result.error) throw Error('Не удалось открыть хранилище')
    return result.value as T | null
  }
  return JSON.parse(localStorage.getItem('forma.' + key) || 'null')
}
export function save(key: string, data: unknown) {
  if (window.forma) {
    if (window.forma.state(key, data).error) throw Error('Не удалось сохранить данные')
  } else localStorage.setItem('forma.' + key, JSON.stringify(data))
}
export async function action(task: string, data?: unknown): Promise<Reply> {
  if (window.forma) return window.forma.action(task, data).catch(() => ({ error: 'Приложение недоступно' }))
  if (task === 'link' && typeof data === 'string' && data.startsWith('https://'))
    window.open(data, '_blank', 'noopener,noreferrer')
  return { error: 'Доступно в настольной версии' }
}
export function seed(today = local(Date.now())) {
  const s: State = blank()
  const ago = (n: number) => shift(today, -n)
  for (const [i, name] of ['Алгоритмы', 'Математика', 'Польский язык', 'Английский язык'].entries())
    s.subjects.push({
      id: uid(),
      name,
      goal: [
        'Подготовиться к интервью',
        'Подготовиться к экзамену по математике',
        'Свободно писать по-польски',
        'Сдать IELTS Academic',
      ][i],
      source: '',
      plans: [{ week: ago(400), minutes: [30, 45, 20, 30][i], days: [4, 3, 5, 3][i] }],
      rule: '',
      note: i
        ? ''
        : '# Скользящее окно\n\n**Идея:** держим две границы и поддерживаем условие внутри окна.\n\n## Пример\nИщем самую длинную подстроку без повторов. В `abcab` первые три буквы различны. Как только встречается вторая `a`, сдвигаем левую границу за первую `a`.\n\nКаждый указатель проходит строку один раз: $O(n)$.',
    })
  s.subjects[0].steps = ['Два указателя', 'Скользящее окно', 'Бинарный поиск'].map((title, i) => ({
    id: uid(),
    title,
    track: 'NeetCode',
    done: i === 0,
  }))
  const titles = [
    'Скользящее окно',
    'Собственные значения',
    'Прошедшее время',
    'IELTS Writing Task 1',
    'Два указателя',
  ]
  titles.forEach((title, i) => {
    const subject = s.subjects[i % 4].id
    s.chats.push({
      id: uid(),
      subject,
      date: ago(i + 1),
      title,
      messages: [
        { role: 'user', content: 'С чего начнём?' },
        {
          role: 'assistant',
          content: i
            ? 'Давай начнём с примера.'
            : 'Представь, что по строке движется рамка. Расширяем её вправо, пока символы внутри различны. Что изменится, когда появится повтор?',
        },
      ],
      draft: '',
      outcome: i ? 0 : undefined,
    })
  })
  for (let i = 1; i < 351; i++) {
    if ((i * 71) % 17 < 5 && i > 4) continue
    for (let j = 0; j < (i % 3 === 0 ? 2 : 1); j++) {
      const k = (i - 1 + j) % 4
      s.entries.push({
        id: uid(),
        date: ago(i),
        text: titles[k],
        subject: s.subjects[k].id,
        ms: (15 + ((i * 13 + j * 3) % 11) * 5) * minute,
        type: 'Практика',
        chat: i <= 4 && !j ? s.chats[k].id : undefined,
      })
    }
  }
  s.due.push({
    id: uid(),
    date: ago(-2),
    moves: 0,
    subject: s.subjects[0].id,
    chat: s.chats[4].id,
    title: 'Обосновать сложность двух указателей',
    done: false,
    fresh: false,
  })
  for (const [i, n] of [15, 45, 20, 10].entries())
    s.entries.push({
      id: uid(),
      date: today,
      text: titles[i],
      subject: s.subjects[i].id,
      ms: n * minute,
      type: 'Практика',
    })
  return s
}
