import { trackUsage, clearUsage, type Usage } from './usage.ts'
import { defaults, resolveAgent, roleFor, type Settings } from './agents.ts'
import { blank, local, minute, shift, uid, type State } from './domain.ts'
export type Model = { slug: string; name: string; levels?: string[] }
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
export type PageAttachment = { chat: string; book: string; page: number; checksum: string; title: string }
export type Sources = {
  linked?: boolean
  books?: { name: string; id: string; pages: number; textPages: number }[]
  history?: { at: number; result: string }[]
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
export type VaultScan = {
  token: string
  folder: string
  skipped: number
  rows: { token: string; name: string; attached: Record<string, string> }[]
}
export type AssistantContext = {
  facts: string[]
  notes: { name: string; text: string; truncated: boolean }[]
  unavailable: string[]
}
export type Reply = {
  mapScopes?: string[]
  review?: {
    ticket: string
    file: string
    diff: { label: string; key: string; local: string; external: string; both: boolean }[]
  }
  oura?: {
    connected: boolean
    callback: string
    last?: number
    next?: number
    problem?: string
    busy?: boolean
  }
  finished?: string
  morning?: { day: string; data: import('./journal.ts').OuraReport }
  context?: AssistantContext
  published?: boolean
  draft?: {
    summary: string
    journal?: import('./journal.ts').Journal
    where: string
    day?: string
    ticket: string
    fileOnly: boolean
  }
  diary?: { label: string; status: 'empty' | 'local' | 'pending' | 'synced' | 'conflict' }
  habitOptions?: {
    label: string
    exists: boolean
    items: import('./strategy.ts').HabitOption[]
    issues: string[]
  }
  vault?: { name: string; key: string; enabled: boolean; memories?: number }
  inbox?: import('./knowledgeImport.ts').Inbox
  audit?: import('./courseAudit.ts').Audit
  found?: {
    files: { id: string; name: string; snippet: string }[]
    total: number
    skipped: number
    limited: boolean
  }
  prepared?: {
    id: string
    added: boolean
    tasks?: import('./sheetTasks.ts').Sheet['tasks']
    ref?: import('./homework.ts').HomeworkFile
  }[]
  ticket?: string
  position?: number
  total?: number
  syncScan?: import('./assistant.ts').LibraryScan
  syncStored?: boolean
  setNames?: string[]
  sheets?: import('./sheetTasks.ts').Sheet[]
  lessonTasks?: import('./lessonDz.ts').LessonTask[]
  homeworkFiles?: import('./homework.ts').HomeworkFile[]
  vaultScan?: VaultScan
  vaultResult?: { added: number; topics: number; duplicates: number }
  usage?: Usage
  handouts?: { id: string; name: string; role: string; pages?: number; text?: string; error?: string }[]
  bookFile?: { hash: string; title: string; url?: string }
  bookRange?: { token: string; length: number }
  pdfFile?: { hash: string; bytes: Uint8Array; title: string; url?: string }
  pdfBytes?: Uint8Array
  article?: import('./research.ts').Imported
  papers?: import('./research.ts').Source[]
  preview?: { image: string; checksum: string }
  articleLocation?: { article: string; section: number }
  references?: {
    tokens?: number
    limit?: number
    turn: number
    rows: {
      page?: number
      inline?: boolean
      image?: boolean
      article?: string
      book?: string
      heading?: string
      file: string
      ref: string
      cited: boolean
      document: boolean
      text: string
    }[]
  }[]
  versions?: { key: string; at: number; subjects: string[]; chats: number; entries: number }[]
  picked?: { ticket: string; label: string; count?: number; length?: number; skipped?: number }
  sources?: Sources
  items?: ShelfItem[]
  generator?: Model & { effort: string }
  body?: string
  lesson?: {
    graphModes?: string[]
    editionFormat?: 'complexity-1' | 'chapter-1'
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
let catalog: Model[] = [],
  sol: Model | undefined
export async function action(task: string, data?: unknown): Promise<Reply> {
  if (window.forma) {
    if (task === 'ask' && catalog.length) {
      const args = data as { purpose?: string; model: string }
      const selected = resolveAgent(
        roleFor(args.purpose),
        read<Settings>('agents') || defaults,
        catalog,
        args.model,
        sol,
      )
      data = { ...args, model: selected.slug, effort: selected.effort, routed: true }
    }
    const reply: Reply = await window.forma
      .action(task, data)
      .catch(() => ({ error: 'Приложение недоступно' }))
    if (task === 'ask' && reply.usage) trackUsage(reply.usage)
    if (reply.models) {
      catalog = reply.models
      sol = reply.generator
    }
    if (task === 'logout') {
      clearUsage()
      catalog = []
      sol = undefined
    }
    return reply
  }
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
  // Synthetic example: one shared prerequisite and two branches that meet in writing.
  const polish = s.subjects[2],
    lesson = s.chats[2]
  const intro = uid(),
    past = uid(),
    sequence = uid()
  polish.steps = [
    {
      id: intro,
      title: 'Рассказать о своём дне в настоящем времени',
      track: 'Рассказ',
      done: true,
      creditedBy: 'manual',
      graphHint: { short: 'Мой день', links: [] },
    },
    {
      id: past,
      title: 'Рассказать о вчерашнем дне',
      track: 'Рассказ',
      done: false,
      graphHint: {
        short: 'Прошедшее время',
        links: [{ id: intro, why: 'Используем знакомые глаголы и меняем время.' }],
      },
    },
    {
      id: sequence,
      title: 'Связать три события с помощью najpierw, potem и na końcu',
      track: 'Рассказ',
      done: false,
      graphHint: {
        short: 'Порядок событий',
        links: [{ id: intro, why: 'Чтобы связать события, нужны отдельные фразы о действиях.' }],
      },
    },
    {
      id: uid(),
      title: 'Написать другу о прошедших выходных',
      track: 'Письмо',
      done: false,
      graphHint: {
        short: 'Письмо другу',
        links: [
          { id: past, why: 'Для рассказа о выходных нужны формы прошедшего времени.' },
          { id: sequence, why: 'Слова-связки помогут выстроить рассказ по порядку.' },
        ],
      },
    },
  ]
  lesson.stepId = past
  lesson.messages = [
    { role: 'assistant', content: 'Скажи «Она читала книгу» и «Он читал книгу».' },
    { role: 'user', content: 'Ona czytał książkę. On czytał książkę.' },
    { role: 'assistant', content: 'В первой фразе нужна женская форма с окончанием -ła. Попробуй ещё раз.' },
    { role: 'user', content: 'Ona czytała książkę. On czytał książkę.' },
  ]
  lesson.outcome = 2
  lesson.summary = 'Окончание исправлено после подсказки. Проверим на другом глаголе.'
  polish.attempts = [
    {
      id: uid(),
      chat: lesson.id,
      turn: 4,
      slot: 0,
      date: lesson.date,
      task: 'Формы глагола czytać',
      skill: 'Прошедшее время · род',
      result: 2,
      axes: [1],
      reason: 'Формы согласованы после подсказки об окончании.',
      error: 'Мужская форма при ona',
      fixed: true,
    },
  ]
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
