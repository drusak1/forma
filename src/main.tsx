import { delta } from '../desktop/profile-delta.mjs'
import { Profile, type ProfileView } from './Profile.tsx'
import { useOura } from './Oura.tsx'
import { Plans } from './Plans.tsx'
import { Target as PlanIcon, BookMarked } from 'lucide-react'
import { ConceptInbox } from './ConceptInbox.tsx'
import { DayStart, JournalPage, Knowledge } from './Journal.tsx'
import { suggestedState, priority } from './journal.ts'
import { DraftBuffer } from './DraftBuffer.tsx'
import { Assistant } from './Assistant.tsx'
import { Bot } from 'lucide-react'
import { HomeworkBoard, HomeworkReminder, type HomeworkStart } from './Homework.tsx'
import { homeworkRows, homeworkShortcut, rollWeeklyHomework, type Homework } from './homework.ts'
import { ClipboardList, LibraryBig } from 'lucide-react'
import { ObsidianImport } from './ObsidianImport.tsx'
import { InterviewCard, InterviewRoom } from './InterviewRoom.tsx'
import { Planner, ScheduleCard } from './Planner.tsx'
import { agenda, weekFor, sessionMinutes } from './schedule.ts'
import { LessonRail } from './LessonRail.tsx'
import { topicDraft } from './topic.ts'
import { LocalReminder } from './LocalReminder.tsx'
import { DailyLab } from './DailyLab.tsx'
import { TutorStyle } from './TutorStyle.tsx'
import { ArticleShelf } from './ArticleShelf.tsx'
import { stage, type ArticleContext, type ReaderTarget } from './articleShelf.ts'
import type { Article } from './research.ts'
import { Research } from './Research.tsx'
import { Coach, ChangeStatus } from './Coach.tsx'
import { attemptKey, nextReview, exercises, type Challenge } from './coaching.ts'
import { modes, feedback, type Mode } from './tutor.ts'
import './series.css'
import { Agents } from './Agents.tsx'
import { defaults, resolveAgent, type Settings } from './agents.ts'
import { useObserver } from './useObserver.ts'
import { Practice } from './Practice.tsx'
import { Correction } from './Correction.tsx'
import { Management } from './Management.tsx'
import { putReading } from './readings.ts'
import { useWeekly } from './Weekly.tsx'
import { BookPage } from './BookPage.tsx'
import type { PageAttachment } from './platform.ts'
import { MaterialStatus, useReferences } from './Materials.tsx'
import { PlanGraph } from './PlanGraph.tsx'
import { Network } from 'lucide-react'
import { LessonProgress } from './LessonProgress.tsx'
import { assessmentRequest, recordProgress, reopen, repairProgressLeaks, splitProgress } from './progress.ts'
import { saveReview } from './wrapup.ts'
import { tutorMessage, timeReport, clockText } from './timing.ts'
import { MethodEditor } from './MethodEditor.tsx'
import { methodRequest } from './method.ts'
import { createRoot } from 'react-dom/client'
import { useState, useRef, useEffect, type ReactNode } from 'react'
import {
  ArrowRight,
  ChevronRight,
  ChartNoAxesColumn,
  Check,
  Plus,
  Play,
  Pause,
  Search,
  Settings2,
  PanelLeft,
  PanelRight,
  CalendarDays,
  Sun,
  ArrowUp,
  BookOpen,
  Square,
  Layers,
  Clock3,
  NotebookPen,
  SlidersHorizontal,
  ChevronDown,
  X,
} from 'lucide-react'
import {
  active,
  type Step,
  blank,
  context,
  dateText,
  duration,
  local,
  minute,
  monday,
  outcomes,
  pick,
  start,
  stop,
  uid,
  shift,
  weekStats,
  type Chat,
  studySteps,
  type Subject,
  type Due,
  type Entry,
  type State,
} from './domain.ts'
import { Route } from './route.tsx'
import { Workspace } from './Workspace.tsx'
import { Library } from './Library.tsx'
import { StudyPlan } from './StudyPlan.tsx'
import { AnswerActions } from './AnswerActions.tsx'
import { planRequest, stepForChat, toggleCredit } from './plan.ts'
import { action, desktop, read, save, seed, type Model } from './platform.ts'
import { tint, Modal, Rich, Import } from './ui.tsx'
import { Calendar, Goals, Bars } from './stats.tsx'
import { Log, Course, Finish } from './forms.tsx'
import './style.css'
import './journal.css'
const startup = desktop
  ? read<{ prompt?: import('./platform.ts').Startup; folder: boolean; warning?: string }>('startup')
  : null
const profile = read<string>('profile') || 'personal',
  demo = profile === 'demo'
const initial = repairProgressLeaks(read<State>(profile) || (demo ? seed() : blank()))
if (initial.version !== 1) throw Error('Неподдерживаемая версия')
if (initial.timer) Object.assign(initial, stop(initial, initial.timer.beat))
if (!startup?.prompt) save(profile, initial)
const nav = [
  ['Сегодня', Sun],
  ['Календарь', CalendarDays],
  ['Активность', ChartNoAxesColumn],
] as const
const time = (ms: number) =>
  [Math.floor(ms / minute), Math.floor(ms / 1000) % 60].map((n) => String(n).padStart(2, '0')).join(':')
type ModalKey =
  | 'assistant'
  | 'homework'
  | 'articles'
  | 'method'
  | 'course'
  | 'log'
  | 'search'
  | 'settings'
  | 'correction'
  | 'finish'
  | 'rule'
  | 'move'
  | 'graph'
  | 'planner'
  | 'route'
  | ''
function App() {
  const [lessonSubject, chooseLessonSubject] = useState<string>()
  const assistantUndo = useRef<import('./assistantAuto.ts').Undo | null>(null)
  const cancelled = useRef(false)
  const [db, set] = useState(initial),
    ref = useRef(db)
  function apply(update: (d: State) => State, operator?: import('./journal.ts').Approval) {
    let next = update(ref.current)
    try {
      if (operator?.review) {
        const result = window.forma?.state('note-commit', operator.review).value as
          { journal: State['journal']; written: boolean } | undefined
        if (!result) return false
        operator.review.written = result.written
        next = { ...ref.current, journal: result.journal }
      } else if (operator) {
        if (
          !window.forma?.state('operator-commit', {
            previous: JSON.parse(JSON.stringify(ref.current)),
            next: JSON.parse(JSON.stringify(next)),
            ticket: operator.ticket,
          }).value
        )
          return false
      } else if (desktop && profile === 'personal') {
        const edits = delta(ref.current, next)
        if (edits !== '[]') save('personal-edit', edits)
      } else save(profile, next)
    } catch {
      alert('Не удалось записать данные. Проверь место на диске.')
      return false
    }
    ref.current = next
    set(next)
    return true
  }
  const [plansTab, startPlans] = useState(0),
    [requestedPeriod, showPeriod] = useState('')
  const [page, go] = useState(0),
    [budget, setBudget] = useState(0),
    [skipped, skip] = useState(''),
    [collapsed, collapse] = useState(false),
    [target, setTarget] = useState(''),
    [subject, setSubject] = useState(''),
    [modal, show] = useState<ModalKey>(''),
    [profileView, startProfile] = useState<ProfileView>('home'),
    [edit, setEdit] = useState<Entry>(),
    [move, toMove] = useState<Due>(),
    [query, search] = useState(''),
    [now, tick] = useState(Date.now),
    [date, setDate] = useState(local(now)),
    [planWeek, setPlanWeek] = useState(''),
    [personalNote, noteMode] = useState(false),
    [preview, previewMode] = useState(false),
    [advanced, advancedMode] = useState(false),
    [noteState, noteStatus] = useState(''),
    [homeText, writeHome] = useState(''),
    [folder] = useState(demo ? '' : read<string>('folder') || ''),
    [online, connected] = useState(false),
    [loading, busy] = useState(''),
    [error, fail] = useState(startup?.warning || ''),
    [model, choose] = useState(read<string>('model') || ''),
    [generator, setGenerator] = useState<Model>(),
    [agents, setAgents] = useState(() => read<Settings>('agents') || defaults),
    [models, catalog] = useState<Model[]>([])
  const generationName = resolveAgent('notebook', agents, models, model, generator).label
  const observerName = resolveAgent('observer', agents, models, model, generator).label
  const aiModel = desktop && !demo && online && models.length ? model : ''
  const railKey = `forma:lessonRail:${profile}`
  const [rail, setRail] = useState(() => {
    const value = localStorage.getItem(railKey)
    return value ? value === 'open' : window.innerWidth >= 1200
  })
  function toggleRail(open: boolean) {
    noteMode(false)
    setRail(open)
    localStorage.setItem(railKey, open ? 'open' : 'closed')
  }
  const [lessonMode, chooseMode] = useState('theory')
  const [bookPage, showBook] = useState<{ book: string; page: number }>()
  const [attached, attach] = useState<PageAttachment>()
  useEffect(() => {
    showBook(undefined)
    chooseMode('theory')
    attach(undefined)
  }, [target])
  const observer = useObserver(db, aiModel, agents.mode, apply)
  const oura = useOura(desktop && !demo, apply)
  const folderMode = !!startup?.folder && !demo
  const end = useRef<HTMLDivElement>(null),
    timer = db.timer,
    today = local(now),
    chat = db.chats.find((x) => x.id === target),
    s = db.subjects.find((x) => x.id === subject),
    current = db.chats.find((x) => x.id === timer?.chat)
  const running = active(db, now),
    entries = running ? [running, ...db.entries] : db.entries,
    selection = page === 0 ? suggestedState(db, today) : db,
    scheduled =
      page === 0 && !timer
        ? agenda(db, today, entries).find(
            (x) => x.left > 0 && selection.subjects.some((s) => s.id === x.course.id),
          )
        : undefined,
    rec = pick(
      selection,
      today,
      entries,
      page === 3
        ? subject
        : scheduled?.course.id ||
            (page === 0 &&
              !timer &&
              selection.subjects.find((x) => !x.archived && priority(db, x.id, today) === 'focus')?.id) ||
            '',
    ),
    stats = s && weekStats(s, today, entries)
  const weekly = useWeekly(
    db,
    now,
    desktop && !demo && online && models.length ? model : '',
    !loading && !modal && (page !== 4 || chat?.outcome !== undefined) && !timer,
    busy,
    apply,
    setting,
    open,
  )
  const toggle = () => {
    if (loading || observer.running) {
      fail('Дождись завершения запроса или отмени его в настройках.')
      return
    }
    apply((d) => stop(d, Date.now()))
    save('profile', demo ? 'personal' : 'demo')
    location.reload()
  }
  function close() {
    show('')
  }
  const [hwStart, setHwStart] = useState<HomeworkStart>({})
  function homework(start: HomeworkStart = {}) {
    setHwStart(start)
    show('homework')
  }
  useEffect(() => {
    if (modal || loading || observer.running) return
    const subjects = rollWeeklyHomework(ref.current.subjects, today)
    if (subjects !== ref.current.subjects) apply((d) => ({ ...d, subjects }))
  }, [today, modal, loading, observer.running])
  function saveAssignment(id: string, task: Homework, remove = false) {
    const course = ref.current.subjects.find((x) => x.id === id && !x.archived)
    if (!course) return false
    const ok = apply((d) => ({
      ...d,
      subjects: d.subjects.map((x) => {
        if (x.id !== id) return x
        const rows = x.homework || []
        const homework = remove
          ? rows.filter((t) => t.id !== task.id)
          : rows.some((t) => t.id === task.id)
            ? rows.map((t) => (t.id === task.id ? task : t))
            : [task, ...rows]
        return { ...x, homework }
      }),
      chats:
        hwStart.draft !== undefined
          ? d.chats.map((c) => (c.id === target && c.draft === hwStart.draft ? { ...c, draft: '' } : c))
          : d.chats,
    }))
    if (ok && hwStart.home !== undefined && homeText === hwStart.home) writeHome('')
    return ok
  }
  function updateChat(c: Chat, patch: Partial<Chat>) {
    return apply((d) => ({ ...d, chats: d.chats.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }))
  }
  function updateSubject(course: Subject, patch: Partial<Subject>) {
    return apply((d) => ({
      ...d,
      subjects: d.subjects.map((x) =>
        x.id === course.id
          ? {
              ...x,
              ...patch,
              ...(patch.note !== undefined && patch.note !== x.note ? { noteAt: Date.now() } : {}),
            }
          : x,
      ),
    }))
  }
  function visit(n: number, sid = '', cid = '') {
    close()
    writeHome('')
    startPlans(0)
    showPeriod('')
    selectSubjectTab(0)
    go(n)
    setSubject(sid)
    setTarget(cid)
    advancedMode(false)
    noteMode(false)
    previewMode(false)
    noteStatus('')
    document.querySelector('main')?.scrollTo(0, 0)
  }
  const [articleOptions, setArticleOptions] = useState<ReaderTarget>({})
  const [shelfOwner, setShelfOwner] = useState('')
  const books = page === 6,
    inShelf = books || page === 5
  const readerCourse = inShelf ? db.subjects.find((x) => x.id === shelfOwner) : s
  const readerContext: ArticleContext = readerCourse
    ? {
        name: readerCourse.name,
        goal: readerCourse.goal,
        steps: readerCourse.steps,
        articles: books ? readerCourse.readerBooks : readerCourse.articles,
      }
    : {
        name: 'Без предмета',
        goal: books ? 'Понять книгу' : 'Понять статью',
        articles: books ? db.readerBooks : db.looseArticles,
      }
  function saveArticles(owner: string, articles: Article[]) {
    if (!owner) return apply((d) => ({ ...d, [books ? 'readerBooks' : 'looseArticles']: articles }))
    const v = ref.current.subjects.find((x) => x.id === owner)
    return !!v && updateSubject(v, books ? { readerBooks: articles } : { articles })
  }
  function openFromShelf(owner: string, target: ReaderTarget = {}) {
    const rows = owner
      ? ref.current.subjects.find((x) => x.id === owner)?.[books ? 'readerBooks' : 'articles']
      : books
        ? ref.current.readerBooks
        : ref.current.looseArticles
    if (target.id) {
      const a = rows?.find((x) => x.id === target.id)
      if (!a || !rows) return
      const index =
        a.pins?.find((p) => p.id === target.pin)?.index ??
        a.history.find((h) => h.at === target.answer)?.index ??
        a.index
      if (
        !saveArticles(
          owner,
          rows.map((x) => (x === a ? { ...x, index, openedAt: Date.now() } : x)),
        )
      )
        return
    }
    setShelfOwner(owner)
    readArticle(target)
  }
  const [graphId, setGraphId] = useState('')
  function openGraph(id = '') {
    setGraphId(id)
    show('graph')
  }
  const [returnToGraph, rememberGraph] = useState('')
  function readArticle(options: typeof articleOptions = {}) {
    rememberGraph(modal === 'graph' ? options.stepId || '' : '')
    setArticleOptions(options)
    show('articles')
  }
  function open(cid: string) {
    const c = ref.current.chats.find((x) => x.id === cid)
    if (c) visit(4, c.subject, c.id)
  }
  function course(v: Subject) {
    visit(3, v.id)
  }
  function launch(
    course: Subject,
    due?: Due,
    draft = '',
    selected?: Step,
    challenge?: Challenge,
    mode?: Mode,
    plannedMinutes?: number,
  ) {
    const step =
      selected || (!challenge && !due && !draft ? studySteps(course).find((x) => !x.done) : undefined)
    challenge = challenge || step?.practice
    const c: Chat = {
      id: uid(),
      date: local(Date.now()),
      subject: course.id,
      stepId: step?.id,
      mode,
      challenge,
      budget: plannedMinutes || budget || (challenge ? 30 : undefined),
      title:
        (challenge && exercises[challenge.kind][0]) ||
        due?.title ||
        step?.title ||
        draft.slice(0, 75) ||
        course.goal.slice(0, 85),
      draft,
      messages: [],
      fresh: challenge ? true : due?.fresh,
      reviewId: due?.id,
    }
    apply((d) => start({ ...d, chats: [c, ...d.chats] }, c.id, Date.now()))
    open(c.id)
    writeHome('')
  }
  function study(step: Step, explain: boolean, material?: string, s = readerCourse) {
    if (!s || s.archived || !s.steps?.some((t) => t.id === step.id)) return
    launch(
      s,
      undefined,
      topicDraft(step, explain, material),
      step,
      undefined,
      explain ? 'teacher' : 'practice',
    )
  }
  function editWeek(week: string) {
    setPlanWeek(week)
    show('planner')
  }
  function startSlot(id: string, left: number) {
    const choice = pick(db, today, entries, id)
    if (!choice || timer || loading) return
    const pending =
      choice.chat ||
      (choice.due &&
        activeChats.find((c) => c.subject === id && c.reviewId === choice.due!.id && c.outcome === undefined))
    const minutes = sessionMinutes(left, budget)
    if (pending) {
      const elapsed = Math.floor(timeReport(pending, entries).lessonSeconds / 60)
      resume(pending, elapsed + minutes <= 240 ? elapsed + minutes : 0, true)
    } else launch(choice.s, choice.due, '', undefined, undefined, undefined, minutes)
  }
  function resume(c: Chat, minutes = budget, scheduled = false) {
    if (ref.current.timer?.chat === c.id) {
      open(c.id)
      return
    }
    apply((d) =>
      start(
        minutes || scheduled
          ? { ...d, chats: d.chats.map((x) => (x.id === c.id ? { ...x, budget: minutes || undefined } : x)) }
          : d,
        c.id,
        Date.now(),
      ),
    )
    open(c.id)
  }
  function pause() {
    apply((d) => stop(d, Date.now()))
  }
  function finish(c: Chat) {
    open(c.id)
    if (timer?.chat === c.id) pause()
    show('finish')
  }
  function add(sid = '', entry?: Entry) {
    if (!db.subjects.length) {
      setSubject('')
      show('course')
      return
    }
    setEdit(entry)
    setLogSubject(sid || s?.id || rec?.s.id || '')
    if (page !== 1 && page !== 2) setDate(today)
    show('log')
  }
  const [logSubject, setLogSubject] = useState(''),
    [editing, editMode] = useState(false)
  function editCourse(existing = false) {
    editMode(existing)
    show('course')
  }
  async function ai(task: string) {
    fail('')
    busy(task)
    const result = await action(task)
    busy('')
    if (result.error) fail(result.error)
    if (task === 'logout') {
      connected(false)
      catalog([])
      if (!result.revoked) fail('Локальный выход выполнен. Проверь доступ приложения в ChatGPT.')
      return
    }
    connected(!!result.connected)
    if (result.models) {
      setGenerator(result.generator)
      catalog(result.models)
      const m =
        result.models.find((m) => m.slug === model)?.slug || (!model ? result.models[0]?.slug : '') || ''
      choose(m)
      save('model', m)
      if (!m) fail('Выбери доступную модель.')
    }
  }
  useEffect(() => {
    if (desktop && !demo)
      action('status').then((v) => {
        if (v.connected) ai('models')
      })
    window.forma?.onBackupWarning((message) => fail(message))
    window.forma?.onPause(() => {
      // Main has already persisted the final heartbeat. Adopt its timer rows
      // rather than applying a second prepend against the old list of entries.
      const persisted = read<State>(profile)
      if (!persisted) return
      const next = { ...ref.current, timer: persisted.timer, entries: persisted.entries }
      ref.current = next
      set(next)
    })
    const interval = setInterval(() => {
      const t = Date.now()
      tick(t)
      const running = ref.current.timer
      if (!running) return
      if (t - running.beat > 45000 || t < running.beat) {
        apply((d) => stop(d, running.beat))
        fail('Пауза: время остановлено на последней отметке. Уточнить можно в календаре.')
      } else if (t - running.beat >= 10000) apply((d) => ({ ...d, timer: { ...running, beat: t } }))
    }, 1000)
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search('')
        show('search')
      }
    }
    function exit() {
      if (ref.current.timer) apply((d) => stop(d, Math.min(Date.now(), d.timer!.beat + 10000)))
    }
    window.addEventListener('keydown', key)
    window.addEventListener('beforeunload', exit)
    return () => {
      clearInterval(interval)
      window.removeEventListener('keydown', key)
      window.removeEventListener('beforeunload', exit)
    }
  }, [])
  useEffect(() => {
    if (!desktop || demo || online || loading) return
    function reconnect() {
      void action('status').then((r) => {
        if (r.connected) void ai('models')
      })
    }
    window.addEventListener('online', reconnect)
    return () => window.removeEventListener('online', reconnect)
  }, [online, loading, model])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [target, chat?.messages.length, loading])
  async function sync(v: Subject, write = false) {
    if (!folder || (!v.file && !write)) return v.note
    const base = v.file?.base ?? null
    const r = await action('note', { id: v.id, base, text: write ? v.note : undefined })
    const current = ref.current.subjects.find((x) => x.id === v.id)!
    if (!current) return v.note
    if (r.error) {
      noteStatus(r.error)
      if (!personalNote) fail('Папка недоступна. Используется локальный конспект.')
      return current.note
    }
    if (
      r.conflict ||
      typeof r.value !== 'string' ||
      (!write && r.value !== base && current.note !== base && r.value !== current.note)
    ) {
      noteStatus('Версии различаются. Локальная сохранена, файл не изменён.')
      setConflict({ id: v.id, text: r.value ?? null })
      if (!personalNote) fail('Конспект изменён с двух сторон. Используется локальная версия.')
      return current.note
    }
    if (!write && current.note !== base && r.value === base) return current.note
    const value = r.value
    updateSubject(v, { file: { base: value, at: Date.now() }, ...(!write ? { note: value } : {}) })
    noteStatus(write ? 'Записано в Obsidian' : 'Конспект актуален')
    setConflict(undefined)
    return write ? current.note : value
  }
  const [merge, reviewMerge] = useState<{ id: string; local: string; base: string | null; draft: string }>()
  const [conflict, setConflict] = useState<{ id: string; text: string | null }>()
  useEffect(() => {
    function refresh() {
      const v = ref.current.subjects.find((x) => x.id === subject)
      if (v?.file) void sync(v)
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [subject, personalNote, folder])
  useEffect(() => {
    if (!folderMode || !folder) return
    const pending = db.subjects.filter(
      (v) => (v.note || v.file) && v.note !== v.file?.base && conflict?.id !== v.id,
    )
    if (!pending.length) return
    const timeout = setTimeout(() => {
      for (const v of pending) void sync(v, true)
    }, 700)
    return () => clearTimeout(timeout)
  }, [folderMode, db.subjects, folder, conflict])
  async function send(c: Chat, v: Subject, retry = false) {
    if (loading || (retry ? c.messages.at(-1)?.role !== 'user' : !c.draft.trim())) return
    const hw = !retry && !v.archived ? homeworkShortcut(c.draft) : undefined
    if (hw !== undefined) return homework({ subject: v.id, text: hw, draft: c.draft })
    if (!demo && (!online || !model || !models.length)) {
      setting()
      return
    }
    const messages = retry
      ? c.messages
      : [...c.messages, { role: 'user' as const, content: c.draft.trim(), at: Date.now() }]
    if (!retry && !updateChat(c, { messages, draft: '' })) return
    chooseMode('theory')
    const imagePage = !c.fresh && attached?.chat === c.id ? attached : undefined
    attach(undefined)
    cancelled.current = false
    fail('')
    busy(c.id)
    try {
      const notes = c.fresh ? '' : await sync(v)
      if (cancelled.current) return
      const reply = demo
        ? {
            answer:
              '**Демонстрация интерфейса.** В этом профиле запросы не уходят в ChatGPT. Попробуй добавить заметку или завершить занятие с повтором.',
            error: '',
          }
        : await action('ask', {
            model,
            lessonMode,
            materialChat: c.id,
            imagePage,
            materialSubject: c.fresh ? undefined : v.id,
            materialQuery: c.title + ' ' + messages.at(-1)?.content,
            messages: context(ref.current, { ...c, messages }, notes, Date.now(), desktop),
          })
      if (cancelled.current) return
      if (!reply.answer) return fail(reply.error || 'Не удалось получить ответ. Сообщение сохранено.')
      const { text, raw } = splitProgress(reply.answer),
        at = Date.now()
      if (!text) return fail('Тьютор не прислал текст ответа. Повтори запрос.')
      const message = tutorMessage(text, at)
      apply((d) => {
        const live = d.chats.find((x) => x.id === c.id)
        if (!live || live.messages.length !== messages.length) return d
        return observer.queue(
          recordProgress(d, { ...live, messages: [...messages, message] }, raw, at),
          live.id,
          raw,
        )
      })
    } catch {
      fail('Запрос прерван. Сообщение сохранено.')
    } finally {
      busy('')
    }
  }
  async function assess(c: Chat, v: Subject) {
    if (loading || c.outcome !== undefined) return
    if (!online || !model || !models.length) return setting()
    busy('assess:' + c.id)
    fail('')
    cancelled.current = false
    try {
      const messages = assessmentRequest(c, v, ref.current)
      const reply = await action('ask', { model, purpose: 'wrapup', messages })
      if (cancelled.current) return
      if (!reply.answer) return fail(reply.error || 'Нет ответа тьютора')
      const raw =
        splitProgress(reply.answer).raw || reply.answer.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')
      const live = ref.current.chats.find((x) => x.id === c.id)
      if (!live || live.messages !== c.messages) return
      const next = recordProgress(ref.current, live, raw, Date.now())
      if (next.chats.find((x) => x.id === c.id)?.progress === live.progress)
        return fail('Оценка не получена. Можно повторить запрос или выбрать «Завершить».')
      apply(() => observer.queue(next, c.id, raw))
    } finally {
      busy('')
    }
  }
  function openProfile(v: ProfileView = 'home') {
    startProfile(v)
    show('settings')
  }
  function setting() {
    openProfile('chat')
  }
  const openHabits = () => {
    visit(8)
    startPlans(3)
  }
  const label =
    page === 9
      ? 'Знания и ошибки'
      : page === 8
        ? 'Планы'
        : page === 7
          ? 'Дневник'
          : books
            ? 'Книги'
            : page === 5
              ? 'Статьи'
              : page < 3
                ? nav[page][0]
                : s?.name
  const visible = db.subjects.filter((v) => !v.archived)
  const activeChats = db.chats.filter((c) => !c.archived && visible.some((v) => v.id === c.subject))
  const pendingHomework = homeworkRows(visible)
  const assigned = chat && s?.homework?.find((t) => t.chatId === chat.id && t.source === 'agent')
  const recent = activeChats.slice(0, 6)
  const interview = page === 4 && chat?.interview && s
  const isLesson = page === 4 && chat && !chat.interview && s
  const interviewProps = { db, apply, open, model: aiModel, blocked: !!loading || !!observer.running }
  const aside = (
    <aside>
      <div className="brand">
        <img src="./mark.svg" />
        Forma <small>0.9.1 Stable</small>
        <button className="icon" title="Свернуть меню" onClick={() => collapse(true)}>
          <PanelLeft />
        </button>
      </div>
      <div className="side-scroll">
        <nav>
          {desktop && !demo && (
            <button
              onClick={() => {
                chooseLessonSubject(undefined)
                show('assistant')
              }}
            >
              <Bot />
              Ассистент
            </button>
          )}
          <button className={page === 7 ? 'on' : ''} onClick={() => visit(7)}>
            <NotebookPen />
            Дневник
          </button>
          <button className={page === 8 ? 'on' : ''} onClick={() => visit(8)}>
            <PlanIcon />
            Планы
          </button>
          <button className={page === 9 ? 'on' : ''} onClick={() => visit(9)}>
            <BookMarked />
            Знания и ошибки
          </button>
          {nav.map(([title, Icon], i) => (
            <button
              key={i}
              className={page === i ? 'on' : ''}
              onClick={() => {
                setDate(today)
                visit(i)
              }}
            >
              <Icon />
              {title}
            </button>
          ))}
          {desktop && (
            <button
              aria-current={page === 5 ? 'page' : undefined}
              className={page === 5 ? 'on' : ''}
              onClick={() => visit(5)}
            >
              <BookOpen />
              Статьи
            </button>
          )}
          {desktop && (
            <button
              aria-current={books ? 'page' : undefined}
              className={books ? 'on' : ''}
              onClick={() => visit(6)}
            >
              <LibraryBig />
              Книги
            </button>
          )}
          {!!visible.length && (
            <button aria-label="Домашка" onClick={() => homework()}>
              <ClipboardList />
              Домашка{!!pendingHomework.length && <kbd>{pendingHomework.length}</kbd>}
            </button>
          )}
          <button
            onClick={() => {
              search('')
              show('search')
            }}
          >
            <Search />
            Поиск<kbd>⌘ K</kbd>
          </button>
        </nav>
        <div className="sidehead">
          Предметы
          <button className="icon" title="Новый предмет" onClick={() => editCourse()}>
            <Plus />
          </button>
        </div>
        <nav>
          {visible.map((v, i) => (
            <button key={v.id} className={s === v ? 'on' : ''} onClick={() => course(v)}>
              <i className="dot" style={{ background: tint(i) }} />
              <span className="clip">{v.name}</span>
            </button>
          ))}
        </nav>
        {db.subjects.some((v) => v.archived) && (
          <details className="archived">
            <summary>Архив предметов</summary>
            <nav>
              {db.subjects
                .filter((v) => v.archived)
                .map((v) => (
                  <button key={v.id} onClick={() => course(v)}>
                    {v.name}
                  </button>
                ))}
            </nav>
          </details>
        )}
        {!!recent.length && (
          <>
            <div className="sidehead">Недавние занятия</div>
            <nav className="history">
              {recent.map((c) => (
                <button className={chat === c ? 'on' : ''} key={c.id} onClick={() => open(c.id)}>
                  <span className="clip">{c.title}</span>
                </button>
              ))}
            </nav>
          </>
        )}
      </div>
      {demo && (
        <button className="demo" onClick={toggle}>
          Выйти из демо <ArrowRight />
        </button>
      )}
      <button className="account" aria-label="Настройки профиля" onClick={() => openProfile()}>
        <span className="avatar">F</span>
        <div className="flex">
          <b>Мой профиль</b>
          <small>{demo ? 'Демо-профиль' : 'Настройки и подключения'}</small>
        </div>
        <Settings2 />
      </button>
    </aside>
  )
  const candidate =
    (page === 0 || page === 3) && !rec?.due && !rec?.chat
      ? nextReview(
          selection,
          today,
          scheduled ? sessionMinutes(scheduled.left, budget) : budget || 30,
          page === 3
            ? subject
            : scheduled?.course.id ||
                (page === 0 && rec && priority(db, rec.s.id, today) === 'focus' ? rec.s.id : ''),
        )
      : undefined
  const focus = candidate && candidate.key !== skipped ? candidate : undefined
  const mentor = focus && db.subjects.find((v) => v.id === focus.subject)
  const saveCoaching = (v: Subject) =>
    updateSubject(v, { steps: v.steps, change: v.change, dismissed: v.dismissed })
  const recommend =
    focus && mentor ? (
      <Coach
        key={focus.key + focus.kind}
        r={focus}
        s={mentor}
        open={open}
        start={(q) =>
          launch(
            mentor,
            undefined,
            '',
            undefined,
            q,
            undefined,
            scheduled ? Math.min(focus.minutes, sessionMinutes(scheduled.left, budget)) : undefined,
          )
        }
        change={saveCoaching}
        skip={() => skip(focus.key)}
      />
    ) : (
      rec && (
        <section className="hero">
          <div className="meta">
            <span>
              <i className="dot" style={{ background: tint(db.subjects.indexOf(rec.s)) }} />
              {rec.s.name}
            </span>
            <Clock3 />
            {scheduled
              ? sessionMinutes(scheduled.left, budget)
              : budget || rec.chat?.budget || rec.stats.left || rec.stats.goal.minutes || 45}{' '}
            мин
          </div>
          <h2>{rec.title}</h2>
          <p>
            {scheduled
              ? 'По расписанию · '
              : page === 0 && !timer && weekFor(db, today)
                ? 'Вне расписания · '
                : ''}
            {rec.reason}
          </p>
          <div className="row">
            <button
              className="primary"
              onClick={() => {
                if (scheduled) return startSlot(scheduled.course.id, scheduled.left)
                const pending =
                  rec.chat ||
                  (rec.due && activeChats.find((c) => c.reviewId === rec.due!.id && c.outcome === undefined))
                if (pending) resume(pending)
                else launch(rec.s, rec.due)
              }}
            >
              <Play size={16} fill="currentColor" />
              {rec.chat ? 'Продолжить' : 'Начать занятие'}
            </button>
            {rec.chat && (
              <button className="subtle" onClick={() => launch(rec.s)}>
                Новое занятие
              </button>
            )}
          </div>
        </section>
      )
    )
  const tutorBox = rec && (
    <form
      className="ask"
      onSubmit={(e) => {
        e.preventDefault()
        const hw = homeworkShortcut(homeText)
        if (hw !== undefined) return homework({ subject: rec.s.id, text: hw, home: homeText })
        if (homeText.trim()) launch(rec.s, undefined, homeText)
      }}
    >
      <NotebookPen />
      <input
        placeholder={`Свой вопрос · ${rec.s.name}`}
        value={homeText}
        maxLength={30000}
        onChange={(e) => writeHome(e.target.value)}
      />
      <button className="primary icon" title="Перейти к новому занятию" disabled={!homeText.trim()}>
        <ArrowUp />
      </button>
    </form>
  )
  const welcome = (
    <div className="welcome stack">
      <section className="hero">
        <h2>С чего начнём?</h2>
        <p>Достаточно одной цели. Учебный план и материалы можно добавить позже.</p>
        <button className="primary" onClick={() => editCourse()}>
          <Plus />
          Создать предмет
        </button>
      </section>
      <div className="duo">
        <button className="card intro" onClick={toggle}>
          <Layers />
          <div className="flex">
            <h2>Посмотреть пример</h2>
            <p>Четыре предмета, урок и календарь в отдельном демо-профиле.</p>
          </div>
          <ChevronRight />
        </button>
        <button className="card intro" onClick={() => openProfile()}>
          <Settings2 />
          <div className="flex">
            <h2>Настроить пространство</h2>
            <p>{online ? 'Управление моделью и конспектами.' : 'Подключить ChatGPT и папку Obsidian.'}</p>
          </div>
          <ChevronRight />
        </button>
      </div>
    </div>
  )
  const main = (
    <div className="stack">
      <header>
        <div>
          <h1>Привет!</h1>
          <p className="date">{dateText(today, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {demo && (
          <button className="outline" onClick={toggle}>
            Демо-профиль <X />
          </button>
        )}
      </header>
      {desktop && !demo && <LocalReminder today={today} subjects={visible} open={course} />}
      {!!visible.length && (
        <DayStart
          model={loading ? '' : aiModel}
          db={db}
          today={today}
          entries={entries}
          apply={apply}
          open={() => visit(7)}
          habits={openHabits}
        />
      )}
      <HomeworkReminder subjects={visible} today={today} show={() => homework()} />

      {rec ? (
        <>
          <div className="session-length row">
            <b>Есть время</b>
            {[15, 30, 60, 0].map((n) => (
              <button
                key={n}
                aria-pressed={budget === n}
                onClick={() => {
                  setBudget(n)
                  skip('')
                }}
              >
                {n ? `${n} мин` : 'По плану'}
              </button>
            ))}
            {skipped && (
              <button className="link" onClick={() => skip('')}>
                Вернуть совет
              </button>
            )}
          </div>
          {recommend}
          {visible.map((v) => (
            <ChangeStatus key={'change' + v.id} s={v} db={db} change={saveCoaching} />
          ))}
          {!focus && tutorBox}
          <ScheduleCard
            db={db}
            today={today}
            entries={entries}
            edit={editWeek}
            start={startSlot}
            budget={budget}
            blocked={!!timer || !!loading}
            calendar={() => {
              setDate(today)
              visit(1)
            }}
          />
          {desktop && !demo && weekly}
          <div className="duo">
            <section className="card">
              <header>
                <h2>Цели недели</h2>
                <button className="icon" title="Добавить предмет" onClick={() => editCourse()}>
                  <Plus />
                </button>
              </header>
              <Goals subjects={visible} entries={entries} day={today} open={course} />
            </section>
            <section className="card">
              <header>
                <h2>Время учёбы</h2>
                <button
                  className="icon"
                  title="Показать активность"
                  onClick={() => {
                    setDate(today)
                    visit(2)
                  }}
                >
                  <ChevronRight />
                </button>
              </header>
              <Bars
                entries={entries}
                today={today}
                jump={(d) => {
                  setDate(d)
                  visit(1)
                }}
              />
            </section>
          </div>
        </>
      ) : visible.length ? (
        <section className="card stack">
          <h2>Сегодня без обязательной темы</h2>
          <p>Предметы остаются доступны через меню.</p>
          <button className="outline" onClick={() => editWeek(monday(today))}>
            План недели
          </button>
        </section>
      ) : (
        welcome
      )}
      {desktop &&
        !demo &&
        (!(db.journal?.labUntil && db.journal.labUntil >= today) ||
          !(db.journal?.readUntil && db.journal.readUntil >= today)) && (
          <>
            <small>Если есть время · не переносится в долги</small>
            <DailyLab
              today={today}
              hideLab={(db.journal?.labUntil || '') >= today}
              hideRead={(db.journal?.readUntil || '') >= today}
              model={aiModel}
              blocked={!!loading || !!observer.running}
            />
          </>
        )}
    </div>
  )
  const [subjectTab, selectSubjectTab] = useState(0)
  function subjectPage(v: Subject) {
    const due = db.due.filter((d) => d.subject === v.id && !d.done)
    return (
      <div className="stack">
        <header>
          <div>
            <h1>{v.name}</h1>
            <p>{v.goal}</p>
          </div>
          <div className="row">
            <button className="icon" title="Настройки предмета" onClick={() => editCourse(true)}>
              <SlidersHorizontal />
            </button>
            <button className="outline" onClick={() => noteMode(!personalNote)}>
              <BookOpen />
              Конспект
            </button>
          </div>
        </header>

        <div className="km-switch" role="group" aria-label="Раздел предмета">
          {['Занятия', 'Практика', 'Материалы', 'История', 'Тьютор'].map((name, i) => (
            <button key={i} aria-pressed={subjectTab === i} onClick={() => selectSubjectTab(i)}>
              {name}
            </button>
          ))}
        </div>
        <div hidden={subjectTab !== 0}>
          <div className="stack">
            {v.archived ? (
              <section className="card row">
                <b className="flex">Предмет в архиве</b>
                <button className="outline" onClick={() => updateSubject(v, { archived: false })}>
                  Вернуть из архива
                </button>
              </section>
            ) : (
              <>
                {recommend}
                <HomeworkReminder subjects={[v]} today={today} show={() => homework({ subject: v.id })} />

                {!focus && tutorBox}
              </>
            )}
            <div className="row">
              {' '}
              {!!v.steps?.length && (
                <button className="outline" onClick={() => openGraph()}>
                  <Network />
                  Граф обучения
                </button>
              )}
              <button
                className="outline"
                onClick={() => {
                  show('route')
                }}
              >
                Маршрут
              </button>
            </div>
            <StudyPlan
              clearFocus={() => updateSubject(v, { focus: undefined })}
              files={desktop && !demo}
              key={'plan-' + v.id}
              subject={v}
              chats={activeChats}
              edit={() => {
                show('route')
              }}
              start={(step, pending) => (pending ? resume(pending) : launch(v, undefined, '', step))}
              toggle={(step) =>
                updateSubject(v, {
                  steps: v.steps?.map((x) => (x.id === step.id ? toggleCredit(x) : x)),
                })
              }
            />
            {stats && (
              <section className="card">
                <header>
                  <h2>За неделю · {duration(stats.ms)}</h2>
                  <button className="link" onClick={() => editCourse(true)}>
                    {stats.goal.days
                      ? `${stats.days} / ${stats.goal.days} дн. по ${stats.goal.minutes} мин`
                      : 'Задать цель'}
                  </button>
                </header>
                {stats.goal.days - stats.days > stats.dates.filter((x) => x >= today).length && (
                  <p>До конца недели не хватает дней для цели. Можно изменить план.</p>
                )}
              </section>
            )}
            {!!due.length && (
              <section className="card">
                <h2>Вернуться позже</h2>
                {due.map((d) => (
                  <div key={d.id} className="listitem">
                    <button className="flex left" onClick={() => open(d.chat)}>
                      {d.title}
                      <small>
                        {dateText(d.date)} · переносов: {d.moves}
                      </small>
                    </button>
                    <button
                      className="link"
                      onClick={() => {
                        const pending = activeChats.find(
                          (x) => x.reviewId === d.id && x.outcome === undefined,
                        )
                        if (pending) resume(pending)
                        else launch(v, d)
                      }}
                    >
                      Начать
                    </button>
                    <button
                      onClick={() => {
                        toMove(d)
                        show('move')
                      }}
                    >
                      Перенести
                    </button>
                    <button
                      className="icon"
                      title="Снять с повторения"
                      onClick={() =>
                        apply((x) => ({ ...x, due: x.due.map((y) => (y === d ? { ...d, done: true } : y)) }))
                      }
                    >
                      <X />
                    </button>
                  </div>
                ))}
              </section>
            )}
          </div>
        </div>
        <div hidden={subjectTab !== 1}>
          <div className="stack">
            {!v.archived && (
              <>
                {' '}
                <InterviewCard key={'mock-' + v.id} {...interviewProps} subject={v} />
              </>
            )}
            {desktop && !demo && !v.archived && (
              <Practice
                key={'practice-' + v.id}
                s={v}
                db={db}
                repeat={(q) => launch(v, undefined, '', undefined, q)}
                observer={observer}
                model={aiModel}
                blocked={!!loading}
                apply={apply}
                open={open}
                settings={setting}
                rules={() => show('rule')}
              />
            )}

            {(demo || !desktop || v.archived) && (
              <p>Историю попыток и ошибок смотри в разделе «Знания и ошибки».</p>
            )}
          </div>
        </div>
        <div hidden={subjectTab !== 2}>
          <div className="stack">
            <div className="row tutor-mode">
              {desktop && !demo && !v.archived && (
                <ObsidianImport key={'import-' + v.id} subject={v} settings={() => editCourse(true)} />
              )}
              {desktop && !demo && (
                <button className="outline" onClick={() => readArticle()}>
                  <BookOpen />
                  Статьи предмета{v.articles?.length ? ` · ${v.articles.length}` : ''}
                </button>
              )}
              {!!v.articles?.length && (
                <button className="link flex clip" onClick={() => readArticle({ id: v.articles![0].id })}>
                  Читать · {v.articles[0].title.slice(0, 45)}
                </button>
              )}
            </div>{' '}
            {desktop && !demo && <MaterialStatus subject={v} edit={() => editCourse(true)} />}
            {desktop && !demo && library(v)}
            {(demo || !desktop) && (
              <p>Для библиотеки и импорта открой личный профиль на Mac. Конспект доступен вверху.</p>
            )}
          </div>
        </div>
        <div hidden={subjectTab !== 3}>
          {' '}
          <section className="card">
            <header>
              <h2>История занятий</h2>
              <button className="link" onClick={() => launch(v)}>
                <Plus />
                Новое занятие
              </button>
            </header>
            <Management
              key={v.id}
              db={db}
              s={v}
              open={open}
              apply={apply}
              blocked={!!timer || !!loading || !!observer.running}
              home={() => visit(0)}
            />
          </section>
        </div>
        <div hidden={subjectTab !== 4}>
          <div className="stack">
            <section className="card stack">
              <h2>Как вести занятия</h2>
              <div className="row">
                {' '}
                <button className="outline" onClick={() => show('method')}>
                  Методика
                </button>
                <button className="outline" onClick={() => show('rule')}>
                  Правила
                </button>
              </div>
              <div className="row tutor-mode">
                {' '}
                <label>
                  Формат по умолчанию
                  <select
                    value={v.mode || 'auto'}
                    onChange={(e) => updateSubject(v, { mode: e.target.value as Mode })}
                  >
                    {Object.entries(modes).map(([k, name]) => (
                      <option key={k} value={k}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <TutorStyle value={v.style || {}} update={(style) => updateSubject(v, { style })} />
            </section>
            <ChangeStatus db={db} s={v} change={saveCoaching} />
          </div>
        </div>
      </div>
    )
  }
  function archive(v: Subject, title: string, body: string, source?: Chat, revision?: string) {
    const item = ref.current.subjects.find((x) => x.id === v.id)
    if (!item || body.length > 180000) return ''
    const { id, readings } = putReading(item, 'lesson', title, body, source, revision)
    return updateSubject(item, { readings }) ? id : ''
  }
  function library(v: Subject, compact = false) {
    return (
      <Library
        key={'library-' + v.id}
        chats={db.chats}
        subject={v}
        compact={compact}
        change={(r) => updateSubject(v, { readings: v.readings?.map((x) => (x.id === r.id ? r : x)) })}
        options={{
          archive: (title, body, id) => archive(v, title, body, undefined, id),
          model: online && models.length ? model : '',
          blocked: !!loading,
          generationName,
          settings: setting,
        }}
      />
    )
  }
  const references = useReferences(
    !demo && desktop ? chat : undefined,
    (book, page) => showBook({ book, page }),
    (id, section) => {
      const a = s?.articles?.find((v) => v.id === id)
      if (!s || !a || !a.sections[section]) return fail('Материал удалён или изменился.')
      if (
        updateSubject(s, { articles: s.articles?.map((v) => (v.id === id ? { ...v, index: section } : v)) })
      )
        readArticle({ id })
    },
  )
  const report = chat && timeReport(chat, entries)
  const lesson = isLesson && (
    <div className="lesson">
      {bookPage && !chat.fresh && (
        <BookPage
          subject={s.id}
          chat={chat.id}
          initial={bookPage}
          attach={chat.outcome === undefined && !loading ? attach : undefined}
          close={() => showBook(undefined)}
        />
      )}
      <header>
        <div className="flex clip">
          <h2 className="clip">{chat.title}</h2>
          <small>
            {chat.date} · {duration(entries.filter((e) => e.chat === chat.id).reduce((a, e) => a + e.ms, 0))}
            {chat.budget ? ` из ${chat.budget} мин` : null}
          </small>
        </div>
        <button
          className="icon rail-toggle"
          title="Обзор занятия"
          aria-expanded={!personalNote && rail}
          onClick={() => toggleRail(personalNote || !rail)}
        >
          <PanelRight />
        </button>
        <button className="outline" onClick={() => noteMode(!personalNote)}>
          <BookOpen />
          Конспект
        </button>
        {chat.outcome === undefined ? (
          <>
            {timer?.chat !== chat.id && (
              <button className="outline" onClick={() => resume(chat)}>
                <Play />
                Продолжить
              </button>
            )}
            <button className="outline" onClick={() => finish(chat)} disabled={!!loading}>
              <Check />
              Завершить
            </button>
          </>
        ) : (
          <button className="primary" onClick={() => launch(s)}>
            Новое занятие
          </button>
        )}
      </header>
      <LessonProgress
        key={chat.id}
        s={s}
        chat={chat}
        assess={() => assess(chat, s)}
        pending={loading === 'assess:' + chat.id}
        disabled={!!loading || demo}
      />
      <div className="thread">
        <div className="messages">
          {!chat.messages.length && (
            <div className="starter">
              <img src="./mark.svg" />
              <h2>{chat.fresh ? 'Реши с чистого листа' : 'Как начнём?'}</h2>
              <p>{chat.title}</p>
              {chat.challenge && (
                <button
                  className="primary"
                  disabled={!!loading}
                  onClick={() => send({ ...chat, draft: 'Дай задание без подсказок.' }, s)}
                >
                  Получить задание
                </button>
              )}
              {chat.outcome === undefined && (
                <div className="row">
                  {(chat.challenge
                    ? ['Дай задание без подсказок', 'Я застрял']
                    : chat.fresh
                      ? ['Проверь моё решение', 'Я застрял']
                      : ['Что у нас на сегодня?', 'Объясни с нуля', 'Сразу к практике']
                  ).map((t) => (
                    <button className="outline" key={t} onClick={() => updateChat(chat, { draft: t })}>
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {chat.messages.map((m, i) => (
            <div className={m.role} key={i} id={`lesson-turn-${i + 1}`} tabIndex={-1}>
              {m.role === 'assistant' ? (
                <>
                  <Rich text={m.content} />
                  {references(i + 1)}
                  {desktop && !demo && (
                    <button
                      className="link"
                      onClick={() =>
                        readArticle({
                          query: (window.getSelection()?.toString() || m.content).trim().slice(0, 250),
                          stepId: chat.stepId,
                        })
                      }
                    >
                      Откуда это следует?
                    </button>
                  )}
                  {chat.outcome === undefined && i === chat.messages.length - 1 && (
                    <details className="feedback">
                      <summary>Объяснить иначе</summary>
                      {feedback.map((item) => (
                        <button
                          key={item}
                          onClick={() =>
                            updateChat(chat, {
                              draft: [chat.draft, item].filter(Boolean).join('\n').slice(0, 30000),
                            })
                          }
                        >
                          {item}
                        </button>
                      ))}
                      <small>
                        Выбор добавится в черновик. Постоянные правила меняются только с твоего согласия.
                      </small>
                    </details>
                  )}
                  {m.task && (
                    <small className="task-time">
                      <Clock3 />
                      {m.task} ·{' '}
                      {report?.turns.find((t) => t.turn === i + 2)
                        ? clockText(report.turns.find((t) => t.turn === i + 2)!.seconds)
                        : i === chat.messages.length - 1 && chat.outcome === undefined
                          ? timer?.chat === chat.id
                            ? 'идёт отсчёт'
                            : 'пауза'
                          : 'нет замера'}
                    </small>
                  )}
                  <AnswerActions
                    chat={chat}
                    key={chat.id + ':' + i}
                    subject={s}
                    text={m.content}
                    model={!demo && online && models.length ? model : ''}
                    generationName={generationName}
                    blocked={!!loading}
                    settings={setting}
                    archive={(title, body) => archive(s, title, body, chat)}
                    saveNote={(fragment) => {
                      const v = ref.current.subjects.find((x) => x.id === s.id)!
                      if (
                        !updateSubject(v, { note: [v.note.trimEnd(), fragment].filter(Boolean).join('\n\n') })
                      )
                        return false
                      advancedMode(true)
                      noteMode(true)
                      previewMode(true)
                      return true
                    }}
                    add={(steps) => updateSubject(s, { steps: [...(s.steps || []), ...steps] })}
                  />
                </>
              ) : (
                m.content
              )}
            </div>
          ))}
          {loading === chat.id && <p role="status">Готовлю ответ…</p>}
          {chat.messages.at(-1)?.role === 'user' && loading !== chat.id && chat.outcome === undefined && (
            <div className="row">
              <small>Сообщение сохранено без ответа.</small>
              <button className="link" disabled={!!loading} onClick={() => send(chat, s, true)}>
                Повторить запрос
              </button>
            </div>
          )}
          {chat.outcome !== undefined && (
            <div className="card">
              <h2>{chat.auto ? 'Занятие завершено тьютором' : 'Итог занятия'}</h2>
              <b>{outcomes[chat.outcome]}</b>
              <p>{chat.summary}</p>
              {assigned ? (
                <div className="hw-summary">
                  <b>Домашка от ИИ · {assigned.done ? 'выполнено' : 'не выполнено'}</b>
                  <p>{assigned.text}</p>
                  <button className="link" onClick={() => homework({ subject: s.id })}>
                    К заданиям
                  </button>
                </div>
              ) : null}
              {!chat.interview &&
                (!assigned ||
                  (!assigned.done && !assigned.items?.some((i) => i.done) && !assigned.files?.length)) &&
                !s.archived &&
                aiModel &&
                chat.messages.length > 0 && (
                  <button
                    className="link"
                    disabled={!!loading}
                    onClick={() => homework({ subject: s.id, chat })}
                  >
                    {assigned ? 'Уточнить домашку' : 'Попросить домашку'}
                  </button>
                )}
              {!chat.interview && !s.archived && (
                <>
                  <ConceptInbox db={db} today={today} apply={apply} chat={chat} />
                  {aiModel && chat.messages.length > 0 && (
                    <button
                      className="link"
                      title="Отправить тьютору до 120 последних реплик для анализа практики и понятий"
                      disabled={!!observer.running || !!loading || observer.pending(chat)}
                      onClick={() => observer.analyze(chat)}
                    >
                      Разобрать практику и понятия с ИИ
                    </button>
                  )}
                </>
              )}
              {chat.observation && (
                <small>
                  {observer.pending(chat)
                    ? 'Анализирую практику…'
                    : chat.observation.status === 'ready'
                      ? 'Практика обновлена в предмете.'
                      : 'Анализ можно повторить в «Практике».'}
                </small>
              )}
              <button className="link" disabled={!!loading} onClick={() => show('correction')}>
                Исправить оценку
              </button>
              {chat.auto && (
                <div className="auto-outcome">
                  <small>
                    {chat.auto.marked
                      ? 'Тема зачтена в программе. '
                      : stepForChat(s, chat) && !stepForChat(s, chat)?.done
                        ? 'Тема остаётся в работе. '
                        : ''}
                    Итог в библиотеке.
                  </small>
                  {db.due
                    .filter((d) => d.id === chat.auto?.repeatId && !d.done)
                    .map((d) => (
                      <small key={d.id}>
                        Повтор · {d.date} · {d.title}
                      </small>
                    ))}
                  {studySteps(s).find((t) => !t.done) && (
                    <small>Дальше · {studySteps(s).find((t) => !t.done)?.title}</small>
                  )}
                  <button
                    className="link"
                    onClick={() => apply((d) => start(reopen(d, chat.id), chat.id, Date.now()))}
                  >
                    Продолжить этот урок
                  </button>
                </div>
              )}
              {report?.tasks.map((t) => (
                <small className="task-time" key={t.name}>
                  <Clock3 />
                  {t.name} · {clockText(t.seconds)}
                </small>
              ))}
            </div>
          )}
          <div ref={end} />
        </div>
      </div>
      {chat.outcome === undefined && (
        <div className="composer">
          {!chat.fresh && attached?.chat === chat.id && (
            <button className="link" onClick={() => attach(undefined)}>
              {attached.title} · стр. {attached.page} · убрать ×
            </button>
          )}
          <DraftBuffer
            key={chat.id}
            lesson={chat.id}
            value={chat.draft}
            save={(draft) => updateChat(chat, { draft })}
          >
            {(input, flush) => (
              <>
                <textarea
                  aria-label="Сообщение"
                  maxLength={30000}
                  placeholder="Спроси о теме или вставь своё решение…"
                  {...input}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      if (flush()) void send({ ...chat, draft: input.value }, s)
                    }
                  }}
                />
                <div className="row">
                  <select
                    className="mode-picker"
                    aria-label="Режим занятия"
                    value={chat.mode || ''}
                    onChange={(e) =>
                      updateChat(chat, { mode: (e.target.value || undefined) as Mode | undefined })
                    }
                  >
                    <option value="">Предмет · {modes[s.mode || 'auto']}</option>
                    {Object.entries(modes).map(([k, name]) => (
                      <option key={k} value={k}>
                        {name}
                      </option>
                    ))}
                  </select>
                  {!chat.fresh && desktop && !demo && (
                    <select
                      className="lesson-mode"
                      aria-label="Материалы для вопроса"
                      disabled={!!loading}
                      value={lessonMode}
                      onChange={(e) => chooseMode(e.target.value)}
                    >
                      <option value="theory">Теория урока</option>
                      {chat.stepId && <option value="practice">Условия задач · разово</option>}
                      {chat.stepId && <option value="solution">Сверить решение · разово</option>}
                      <option value="books">Поиск в книгах · разово</option>
                    </select>
                  )}
                  {!chat.fresh && desktop && !demo && (
                    <button
                      className="link"
                      disabled={!!loading}
                      onClick={() => showBook({ book: '', page: 1 })}
                      title="Приложить страницу учебника"
                    >
                      PDF
                    </button>
                  )}
                  <Import
                    add={(t) => {
                      if (t.length + input.value.length > 30000) return alert('Ограничение: 30 000 знаков.')
                      updateChat(chat, { draft: input.value + '\n' + t })
                    }}
                  />
                  <button className="link" onClick={setting}>
                    {demo
                      ? 'Демо · без ИИ'
                      : models.find((x) => x.slug === model)?.name || 'Подключить ChatGPT'}
                    <ChevronDown />
                  </button>
                  <div className="flex" />
                  {loading === chat.id ? (
                    <button
                      className="icon"
                      title="Остановить"
                      onClick={() => {
                        cancelled.current = true
                        void action('cancel')
                      }}
                    >
                      <Square />
                    </button>
                  ) : (
                    <button
                      className="primary icon"
                      title="Отправить"
                      disabled={!input.value.trim() || !!loading}
                      onClick={() => {
                        if (flush()) void send({ ...chat, draft: input.value }, s)
                      }}
                    >
                      <ArrowUp />
                    </button>
                  )}
                </div>
              </>
            )}
          </DraftBuffer>
        </div>
      )}
    </div>
  )
  const notebook = s && personalNote && (
    <section className="notes">
      <header>
        <h2>Материалы</h2>
        {advanced && (
          <>
            <button className="link" onClick={() => previewMode(!preview)}>
              {preview ? 'Изменить' : 'Просмотр'}
            </button>
          </>
        )}
        <button className="icon" title="Закрыть конспект" onClick={() => noteMode(false)}>
          <X />
        </button>
      </header>
      {desktop && !demo && library(s, true)}
      <button className="link" onClick={() => advancedMode(!advanced)}>
        {advanced ? 'Скрыть Markdown' : 'Исходный Markdown'}
      </button>
      {(advanced || demo) && (
        <>
          {' '}
          <p>{s.name} · Markdown</p>
          {preview ? (
            <div className="flex scroll">
              <Rich text={s.note || 'Конспект пока пуст.'} />
            </div>
          ) : (
            <DraftBuffer
              key={s.id}
              value={s.note}
              save={(note) => {
                const ok = updateSubject(s, { note })
                if (ok) noteStatus(folderMode ? 'Сохраняем в папке…' : 'Сохранено локально')
                return ok
              }}
            >
              {(input) => (
                <textarea
                  aria-label="Конспект"
                  placeholder="Пиши здесь или добавь ответ тьютора…"
                  {...input}
                />
              )}
            </DraftBuffer>
          )}
          <small>
            {noteState ||
              (folderMode
                ? 'Конспект сохраняется в папке автоматически.'
                : 'Изменения сохраняются на устройстве.')}{' '}
            {s.file && `Сверено: ${new Date(s.file.at).toLocaleString('ru')}`}
          </small>
        </>
      )}
      {conflict?.id === s.id && (
        <details>
          <summary>Сравнить с файлом</summary>
          <pre>{conflict.text ?? 'Файл не найден'}</pre>
          <button
            onClick={() => {
              reviewMerge({
                id: s.id,
                local: s.note,
                base: conflict.text,
                draft: [s.note, conflict.text].filter(Boolean).join('\n\n---\n\n'),
              })
            }}
          >
            Объединить локально
          </button>
        </details>
      )}
      {merge?.id === s.id && (
        <Modal title="Проверить объединение" close={() => reviewMerge(undefined)}>
          <p>Пока это черновик. Обе исходные версии остаются на месте.</p>
          <textarea
            aria-label="Результат объединения"
            rows={12}
            style={{ width: '100%' }}
            value={merge.draft}
            onChange={(e) => reviewMerge({ ...merge, draft: e.target.value })}
          />
          <div className="row">
            <button
              className="primary"
              disabled={
                s.note !== merge.local || conflict?.id !== s.id || conflict.text !== merge.base || !folder
              }
              onClick={async () => {
                const r = await action('note', { id: s.id, base: merge.base, text: merge.draft })
                if (r.error) {
                  fail(r.error)
                  return
                }
                if (r.conflict || r.value !== merge.draft) {
                  setConflict({ id: s.id, text: r.value ?? null })
                  noteStatus('Файл изменился. Сравни версии заново.')
                  return
                }
                const current = ref.current.subjects.find((x) => x.id === s.id)
                if (
                  current?.note === merge.local &&
                  updateSubject(current, { note: merge.draft, file: { base: merge.draft, at: Date.now() } })
                ) {
                  setConflict(undefined)
                  noteStatus('Записано в Obsidian')
                } else setConflict({ id: s.id, text: merge.draft })
                reviewMerge(undefined)
              }}
            >
              Подтвердить и записать
            </button>
            <button onClick={() => reviewMerge(undefined)}>Отменить объединение</button>
          </div>
          {(merge.local !== s.note || conflict?.id !== s.id || conflict.text !== merge.base) && (
            <p>Оригинал изменился. Скопируй нужные строки и сравни версии ещё раз.</p>
          )}
        </Modal>
      )}
      {advanced &&
        (folder ? (
          <button className="outline" onClick={() => sync(s, true)}>
            {folderMode ? 'Сохранить сейчас' : 'Записать в Obsidian'}
          </button>
        ) : (
          !demo && (
            <button className="link" onClick={() => openProfile('vault')}>
              Подключить Obsidian
            </button>
          )
        ))}
    </section>
  )
  const q = query.toLowerCase()
  const found = (...a: (string | undefined)[]) => a.join(' ').toLowerCase().includes(q)
  function dialog(title: string, node: ReactNode) {
    return (
      <Modal title={title} close={close}>
        {node}
      </Modal>
    )
  }
  return (
    <div className="workspace">
      {!collapsed && aside}
      <div className="view">
        <div className="top">
          {collapsed && (
            <button className="icon" title="Развернуть меню" onClick={() => collapse(false)}>
              <PanelLeft />
            </button>
          )}
          {s ? (
            <button className="link" onClick={() => course(s)}>
              {s.name}
            </button>
          ) : (
            label
          )}
          {chat && (
            <>
              <ChevronRight />
              Занятие
            </>
          )}
          <div className="flex" />
          {current && running && (
            <div className="row timer">
              <button onClick={() => open(current.id)}>
                <Clock3 />
                {db.subjects.find((x) => x.id === current.subject)?.name} · {time(running.ms)}
              </button>
              <button className="icon" title="Пауза" onClick={pause}>
                <Pause />
              </button>
            </div>
          )}
          {db.subjects.length > 0 && (
            <button className="outline" onClick={() => add()}>
              <Plus />
              Добавить занятие
            </button>
          )}
        </div>
        {error && modal !== 'settings' && (
          <div role="alert">
            {error}
            <button className="icon" onClick={() => fail('')}>
              <X />
            </button>
          </div>
        )}
        <div className="body">
          <main className={isLesson ? 'chat' : ''}>
            {isLesson ? (
              lesson
            ) : (
              <div className="content">
                {interview && chat && s ? (
                  <InterviewRoom
                    key={chat.id}
                    {...interviewProps}
                    subject={s}
                    chat={chat}
                    entries={entries}
                    busy={busy}
                    loading={loading}
                    settings={setting}
                    demo={demo}
                    back={() => course(s)}
                    fail={fail}
                  />
                ) : page === 0 ? (
                  main
                ) : page === 8 ? (
                  <Plans
                    key={plansTab + ':' + requestedPeriod}
                    db={db}
                    apply={apply}
                    today={today}
                    initialTab={plansTab}
                    initialPeriod={requestedPeriod}
                    entries={entries}
                    folder={folderMode}
                  />
                ) : page === 9 ? (
                  <div className="stack jr">
                    <h1>Знания и ошибки</h1>
                    <Knowledge
                      db={db}
                      apply={apply}
                      today={today}
                      entries={entries}
                      open={open}
                      folder={folderMode}
                      practice={
                        timer || loading
                          ? undefined
                          : (owner, draft, id) => {
                              const course = db.subjects.find((x) => x.id === owner && !x.archived)
                              if (!course || ref.current.timer) return
                              const step = course.steps?.find((t) => t.id === id)
                              launch(course, undefined, draft, step, undefined, 'practice')
                            }
                      }
                    />
                  </div>
                ) : page === 7 ? (
                  <JournalPage
                    key={requestedPeriod}
                    habits={openHabits}
                    oura={oura}
                    initialDay={requestedPeriod}
                    db={db}
                    today={today}
                    entries={entries}
                    apply={apply}
                    open={open}
                    folder={folderMode}
                  />
                ) : inShelf ? (
                  <ArticleShelf
                    key={page}
                    books={books}
                    db={db}
                    demo={demo}
                    open={openFromShelf}
                    finish={({ owner, article }) => {
                      const rows =
                        (owner
                          ? books
                            ? owner.readerBooks
                            : owner.articles
                          : books
                            ? db.readerBooks
                            : db.looseArticles) ?? []
                      saveArticles(
                        owner?.id || '',
                        rows.map((a) =>
                          a.id === article.id
                            ? { ...a, finished: stage(a) !== 'Прочитано', openedAt: Date.now() }
                            : a,
                        ),
                      )
                    }}
                  />
                ) : page === 3 && s ? (
                  subjectPage(s)
                ) : (
                  <Calendar
                    schedule={weekFor(db, date)}
                    editWeek={editWeek}
                    map={page === 2}
                    subjects={db.subjects}
                    entries={entries}
                    today={today}
                    day={date}
                    setDay={setDate}
                    edit={add}
                    open={open}
                    activeId={timer?.id}
                  />
                )}
              </div>
            )}
          </main>
          {notebook}
          {isLesson && report && !personalNote && rail && (
            <LessonRail
              key={chat.id}
              db={db}
              subject={s}
              chat={chat}
              report={report}
              files={desktop && !demo}
              graph={openGraph}
              article={readArticle}
              notebook={() => noteMode(true)}
              now={now}
              rules={() => show('rule')}
              style={(style) => updateSubject(s, { style })}
              close={() => toggleRail(false)}
            />
          )}
        </div>
      </div>
      {modal === 'assistant' && !demo && (
        <Assistant
          db={db}
          today={today}
          entries={entries}
          apply={apply}
          model={aiModel}
          blocked={!!loading || !!observer.running}
          close={close}
          lessonSubject={lessonSubject}
          undo={assistantUndo}
          open={(where, day) => {
            if (where === 'Дневник') {
              visit(7)
              showPeriod(day || '')
              return
            }
            if (['Планы', 'Привычки', 'Идеи', 'Вишлист'].includes(where)) {
              visit(8)
              startPlans(
                where === 'Привычки'
                  ? 3
                  : where === 'Идеи'
                    ? 4
                    : where === 'Вишлист'
                      ? 5
                      : day?.includes('-Q')
                        ? 1
                        : 0,
              )
              showPeriod(day || '')
              return
            }
            if (where === 'План обучения' && day) {
              visit(3, day)
              return
            }
            if (where === 'Домашка') {
              homework()
              return
            }
            if (day) setDate(day)
            visit(where === 'Календарь' ? 1 : where === 'Книги' ? 6 : 5)
          }}
        />
      )}
      {modal === 'homework' && !!visible.length && (
        <HomeworkBoard
          subjects={visible}
          chats={db.chats}
          today={today}
          lessonTasks={
            desktop && !demo
              ? (id) => {
                  chooseLessonSubject(id)
                  show('assistant')
                }
              : undefined
          }
          start={hwStart}
          model={aiModel}
          blocked={!!loading || !!observer.running}
          localFiles={desktop && !demo}
          close={close}
          save={saveAssignment}
          open={open}
        />
      )}
      {modal === 'articles' && (inShelf || s) && (
        <Research
          books={books}
          shelf={inShelf ? { owner: shelfOwner, subjects: visible, choose: setShelfOwner } : undefined}
          s={readerContext}
          initial={articleOptions}
          practice={
            !readerCourse || readerCourse.archived
              ? undefined
              : (step, text) => study(step, false, text, readerCourse)
          }
          model={aiModel}
          blocked={!!loading}
          save={(articles) => saveArticles(readerCourse?.id || '', articles)}
          settings={setting}
          close={returnToGraph ? () => openGraph(returnToGraph) : close}
        />
      )}
      {modal === 'planner' && (
        <Planner
          key={planWeek}
          db={db}
          today={today}
          week={planWeek}
          entries={entries}
          close={close}
          apply={apply}
        />
      )}
      {modal === 'settings' && (
        <Profile
          initial={profileView}
          close={close}
          online={online}
          models={models}
          model={model}
          selectModel={(v) => {
            save('model', v)
            choose(v)
          }}
          ai={ai}
          loading={loading}
          analysing={!!observer.running}
          timer={!!timer}
          demo={demo}
          toggle={toggle}
          error={error}
          fail={fail}
          folder={folderMode ? folder : ''}
          oura={oura}
          study={
            <>
              <div className="profile-block">
                <h3>Преподаватель</h3>
                <div className="row">
                  <button className="outline" onClick={() => show('rule')}>
                    Правила преподавателя
                  </button>
                  {s && (
                    <button className="outline" onClick={() => show('route')}>
                      Маршрут
                    </button>
                  )}
                </div>
                <small>
                  {s
                    ? 'Открыт предмет: ' + s.name + '. Правила можно задать для него или для всех предметов.'
                    : 'Сейчас доступны общие правила. Для маршрута и отдельных правил сначала открой нужный предмет.'}
                </small>
              </div>
              {desktop && !demo && (
                <>
                  <label className="row profile-check">
                    <input
                      type="checkbox"
                      checked={!db.coachOff}
                      onChange={(e) => apply((d) => ({ ...d, coachOff: !e.target.checked }))}
                    />
                    <span>
                      Предлагать адаптивные повторения
                      <small>Подбирать практику с учётом прошлых занятий.</small>
                    </span>
                  </label>
                  <Agents
                    models={models}
                    model={model}
                    sol={generator}
                    value={agents}
                    disabled={!!loading || !!observer.running}
                    change={(v) => {
                      save('agents', v)
                      setAgents(v)
                    }}
                  />
                  {observer.running && (
                    <button className="link" onClick={() => action('cancel-observer')}>
                      Остановить анализ практики
                    </button>
                  )}
                  <small>Повторения и настройки разбора сохраняются сразу.</small>
                </>
              )}
            </>
          }
        />
      )}
      {modal === 'course' && (
        <Course
          allowSources={desktop && !demo}
          s={editing ? s : undefined}
          close={close}
          today={today}
          submit={(v) => {
            if (editing) updateSubject(v, { name: v.name, goal: v.goal, source: v.source, plans: v.plans })
            else apply((d) => ({ ...d, subjects: [...d.subjects, v] }))
            course(v)
          }}
        />
      )}
      {modal === 'log' && (
        <Log
          close={close}
          subjects={db.subjects}
          entry={edit}
          day={date > today ? today : date}
          subject={logSubject}
          rows={entries}
          submit={(e) => {
            apply((d) => ({ ...d, entries: [e, ...d.entries.filter((x) => x.id !== e.id)] }))
            setDate(e.date)
            close()
          }}
          remove={(e) => {
            apply((d) => ({ ...d, entries: d.entries.filter((x) => x.id !== e.id) }))
            close()
          }}
        />
      )}
      {modal === 'correction' && chat && s && (
        <Correction
          chat={chat}
          subject={s}
          entries={db.entries}
          model={!demo && online && models.length ? model : ''}
          close={close}
          save={(outcome, summary) => {
            if (updateChat(chat, { outcome, summary })) close()
          }}
        />
      )}
      {modal === 'finish' && chat && s && (
        <Finish
          chats={db.chats}
          generationName={observerName}
          close={close}
          today={today}
          chat={chat}
          subject={s}
          step={stepForChat(s, chat)}
          entries={db.entries}
          model={!demo && online && models.length && !loading ? model : ''}
          submit={(c, due, completed, note, next, assignment) => {
            if (
              apply((d) =>
                observer.queue(saveReview(d, c, due, completed, note, next, false, assignment), c.id),
              )
            )
              visit(3, c.subject)
          }}
        />
      )}
      {modal === 'graph' && s?.steps?.length ? (
        <PlanGraph
          db={db}
          openChat={open}
          files={desktop && !demo}
          readArticle={desktop && !demo ? readArticle : undefined}
          subject={s}
          initialId={graphId}
          study={study}
          review={(d) => {
            const pending = activeChats.find(
              (c) => c.subject === s.id && c.reviewId === d.id && c.outcome === undefined,
            )
            if (pending) resume(pending)
            else launch(s, d)
          }}
          retry={(a) => {
            const key = attemptKey(a)
            const pending = activeChats.find(
              (c) =>
                c.subject === s.id &&
                c.challenge?.key === key &&
                c.challenge.kind === 'redo' &&
                c.outcome === undefined,
            )
            if (pending) resume(pending)
            else launch(s, undefined, '', undefined, { key, task: a.task, skill: a.skill, kind: 'redo' })
          }}
          close={close}
          start={(step, pending) => (pending ? resume(pending) : launch(s, undefined, '', step))}
          save={(steps) => updateSubject(s, { steps })}
        />
      ) : null}
      {modal === 'route' && s && (
        <Route
          initial={s.steps || []}
          close={close}
          demo={demo}
          settings={setting}
          save={(steps) => {
            if (updateSubject(s, { steps })) close()
          }}
          generate={
            !demo && online && model && models.length
              ? async (steps, focus, linksOnly) => {
                  if (loading) return { error: 'Дождись завершения текущего запроса.' }
                  busy('plan')
                  try {
                    return await action('ask', {
                      model,
                      purpose: 'plan',
                      ...(!linksOnly ? { materialSubject: s.id, materialQuery: s.goal + ' ' + focus } : {}),
                      messages: planRequest(ref.current, s, steps, today, focus, linksOnly),
                    })
                  } finally {
                    busy('')
                  }
                }
              : undefined
          }
        />
      )}
      {modal === 'move' &&
        move &&
        dialog(
          'Перенести задачу',
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const date = String(new FormData(e.currentTarget).get('date'))
              apply((d) => ({
                ...d,
                due: d.due.map((x) => (x.id === move.id ? { ...x, moves: x.moves + 1, date } : x)),
              }))
              close()
            }}
          >
            <label>
              Вернуться не раньше
              <input type="date" name="date" min={shift(move.date > today ? move.date : today, 1)} required />
            </label>
            <button className="primary">Перенести</button>
          </form>,
        )}
      {modal === 'method' && s && (
        <MethodEditor
          subject={s}
          close={close}
          demo={demo}
          settings={setting}
          generate={
            !demo && online && model && models.length
              ? async () => {
                  if (loading) return { error: 'Дождись завершения текущего запроса.' }
                  busy('method')
                  try {
                    return await action('ask', {
                      model,
                      purpose: 'plan',
                      materialSubject: s.id,
                      materialQuery: s.goal,
                      messages: methodRequest(ref.current, s),
                    })
                  } finally {
                    busy('')
                  }
                }
              : undefined
          }
          save={(text) => {
            updateSubject(s, { method: text ? { text, goal: s.goal } : undefined })
            close()
          }}
        />
      )}
      {modal === 'rule' &&
        dialog(
          'Правила преподавателя',
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              apply((d) => ({
                ...d,
                rule: String(data.get('global')),
                subjects: d.subjects.map((x) =>
                  x.id === subject ? { ...x, rule: String(data.get('local')) } : x,
                ),
              }))
              close()
            }}
          >
            <label>
              Для всех предметов
              <textarea name="global" defaultValue={db.rule} maxLength={2000} />
            </label>
            {s && (
              <label>
                Только для «{s.name}»<textarea name="local" defaultValue={s.rule} maxLength={2000} />
              </label>
            )}
            <button className="primary">Подтвердить правила</button>
          </form>,
        )}
      {modal === 'search' &&
        dialog(
          'Поиск',
          <div className="stack">
            <input
              autoFocus
              placeholder="Тема, дата, номер задачи…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div>
              {db.subjects
                .filter((v) => !v.archived && found(v.name, v.note, v.goal))
                .map((v) => (
                  <button
                    key={v.id}
                    className="listitem"
                    onClick={() => {
                      course(v)
                      advancedMode(true)
                      noteMode(true)
                    }}
                  >
                    <BookOpen />
                    {v.name} · Конспект
                  </button>
                ))}
              {activeChats
                .filter((c) =>
                  found(
                    c.title,
                    c.date,
                    c.summary,
                    db.subjects.find((v) => v.id === c.subject)?.name,
                    ...c.messages.map((x) => x.content),
                  ),
                )
                .map((c) => (
                  <button key={c.id} className="listitem" onClick={() => open(c.id)}>
                    {c.title}
                    <small>{c.date}</small>
                  </button>
                ))}
            </div>
          </div>,
        )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  startup?.prompt ? <Workspace initial={startup.prompt} /> : <App />,
)
