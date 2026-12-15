import { MaterialStatus } from './Materials.tsx'
import { PlanGraph } from './PlanGraph.tsx'
import { Network } from 'lucide-react'
import { LessonProgress } from './LessonProgress.tsx'
import { assessmentRequest, recordProgress, reopen, splitProgress } from './progress.ts'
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
  ExternalLink,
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
  outcomes,
  pick,
  start,
  stop,
  uid,
  shift,
  weekStats,
  type Chat,
  type Subject,
  type Due,
  type Entry,
  type State,
} from './domain.ts'
import { Route } from './route.tsx'
import { Workspace } from './Workspace.tsx'
import { VaultProfile } from './VaultProfile.tsx'
import { Library } from './Library.tsx'
import { StudyPlan } from './StudyPlan.tsx'
import { AnswerActions } from './AnswerActions.tsx'
import { planRequest, stepForChat } from './plan.ts'
import { action, desktop, read, save, seed, type Model } from './platform.ts'
import { tint, Modal, Rich, Stack, Import } from './ui.tsx'
import { Calendar, Goals, Bars } from './stats.tsx'
import { Log, Course, Finish } from './forms.tsx'
import './style.css'
const startup = desktop
  ? read<{ prompt?: import('./platform.ts').Startup; folder: boolean; warning?: string }>('startup')
  : null
const profile = read<string>('profile') || 'personal',
  demo = profile === 'demo'
const initial = read<State>(profile) || (demo ? seed() : blank())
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
  | 'method'
  | 'course'
  | 'log'
  | 'search'
  | 'settings'
  | 'finish'
  | 'rule'
  | 'stack'
  | 'move'
  | 'graph'
  | 'route'
  | ''
function App() {
  const cancelled = useRef(false)
  const [db, set] = useState(initial),
    ref = useRef(db)
  function apply(update: (d: State) => State) {
    const next = update(ref.current)
    try {
      save(profile, next)
    } catch {
      alert('Не удалось записать данные. Проверь место на диске.')
      return false
    }
    ref.current = next
    set(next)
    return true
  }
  const [page, go] = useState(0),
    [collapsed, collapse] = useState(false),
    [target, setTarget] = useState(''),
    [subject, setSubject] = useState(''),
    [modal, show] = useState<ModalKey>(''),
    [edit, setEdit] = useState<Entry>(),
    [move, toMove] = useState<Due>(),
    [query, search] = useState(''),
    [now, tick] = useState(Date.now),
    [date, setDate] = useState(local(now)),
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
    [generator, setGenerator] = useState(''),
    [models, catalog] = useState<Model[]>([])
  const generationName = generator || `${models.find((x) => x.slug === model)?.name || model} · модель чата`
  const folderMode = !!startup?.folder && !demo
  const end = useRef<HTMLDivElement>(null),
    timer = db.timer,
    today = local(now),
    chat = db.chats.find((x) => x.id === target),
    s = db.subjects.find((x) => x.id === subject),
    current = db.chats.find((x) => x.id === timer?.chat)
  const running = active(db, now),
    entries = running ? [running, ...db.entries] : db.entries,
    rec = pick(db, today, entries, page === 3 ? subject : ''),
    stats = s && weekStats(s, today, entries)
  const toggle = () => {
    if (loading) {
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
  function updateChat(c: Chat, patch: Partial<Chat>) {
    return apply((d) => ({ ...d, chats: d.chats.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }))
  }
  function updateSubject(course: Subject, patch: Partial<Subject>) {
    return apply((d) => ({
      ...d,
      subjects: d.subjects.map((x) => (x.id === course.id ? { ...x, ...patch } : x)),
    }))
  }
  function visit(n: number, sid = '', cid = '') {
    close()
    writeHome('')
    go(n)
    setSubject(sid)
    setTarget(cid)
    advancedMode(false)
    noteMode(false)
    previewMode(false)
    noteStatus('')
    document.querySelector('main')?.scrollTo(0, 0)
  }
  function open(cid: string) {
    const c = ref.current.chats.find((x) => x.id === cid)
    if (c) visit(4, c.subject, c.id)
  }
  function course(v: Subject) {
    visit(3, v.id)
  }
  function launch(course: Subject, due?: Due, draft = '', selected?: Step) {
    const step = selected || (!due && !draft ? course.steps?.find((x) => !x.done) : undefined)
    const c: Chat = {
      id: uid(),
      date: local(Date.now()),
      subject: course.id,
      stepId: step?.id,
      title: due?.title || step?.title || draft.slice(0, 75) || course.goal.slice(0, 85),
      draft,
      messages: [],
      fresh: due?.fresh,
      reviewId: due?.id,
    }
    apply((d) => start({ ...d, chats: [c, ...d.chats] }, c.id, Date.now()))
    open(c.id)
    writeHome('')
  }
  function resume(c: Chat) {
    if (ref.current.timer?.chat === c.id) {
      open(c.id)
      return
    }
    apply((d) => start(d, c.id, Date.now()))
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
      setGenerator(result.generator ? `${result.generator.name} · ${result.generator.effort}` : '')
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
    window.forma?.onPause(() => apply((d) => (d.timer ? stop(d, d.timer.beat) : d)))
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
    end.current?.scrollIntoView({ block: 'end' })
  }, [target, chat?.messages.length, loading])
  async function sync(v: Subject, write = false) {
    if (!folder || (!v.file && !write)) return v.note
    const base = v.file?.base ?? null
    const r = await action('note', { id: v.id, base, text: write ? v.note : undefined })
    const current = ref.current.subjects.find((x) => x.id === v.id)!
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
    if (!demo && (!online || !model || !models.length)) {
      show('settings')
      return
    }
    const messages = retry
      ? c.messages
      : [...c.messages, { role: 'user' as const, content: c.draft.trim(), at: Date.now() }]
    if (!retry && !updateChat(c, { messages, draft: '' })) return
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
            materialSubject: c.fresh ? undefined : v.id,
            materialQuery: c.title + ' ' + messages.at(-1)?.content,
            messages: context(ref.current, { ...c, messages }, notes),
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
        return recordProgress(d, { ...live, messages: [...messages, message] }, raw, at)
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
      apply(() => next)
    } finally {
      busy('')
    }
  }
  function setting() {
    show('settings')
  }
  const label = page < 3 ? nav[page][0] : s?.name
  const recent = db.chats.slice(0, 6)
  const isLesson = page === 4 && chat && s
  const aside = (
    <aside>
      <div className="brand">
        <img src="./mark.svg" />
        Forma
        <button className="icon" title="Свернуть меню" onClick={() => collapse(true)}>
          <PanelLeft />
        </button>
      </div>
      <nav>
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
        {db.subjects.map((v, i) => (
          <button key={v.id} className={s === v ? 'on' : ''} onClick={() => course(v)}>
            <i className="dot" style={{ background: tint(i) }} />
            <span className="clip">{v.name}</span>
          </button>
        ))}
      </nav>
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
      <div className="push" />
      {demo && (
        <button className="demo" onClick={toggle}>
          Выйти из демо <ArrowRight />
        </button>
      )}
      <button className="account" aria-label="Настройки профиля" onClick={setting}>
        <span className="avatar">F</span>
        <div className="flex">
          <b>Мой профиль</b>
          <small>{demo ? 'Демо-профиль' : online ? 'ChatGPT' : 'Личное пространство'}</small>
        </div>
        <Settings2 />
      </button>
    </aside>
  )
  const recommend = rec && (
    <section className="hero">
      <div className="meta">
        <span>
          <i className="dot" style={{ background: tint(db.subjects.indexOf(rec.s)) }} />
          {rec.s.name}
        </span>
        <Clock3 />
        {rec.stats.left || rec.stats.goal.minutes || 45} мин
      </div>
      <h2>{rec.title}</h2>
      <p>{rec.reason}</p>
      <div className="row">
        <button
          className="primary"
          onClick={() => {
            const pending =
              rec.chat ||
              (rec.due && db.chats.find((c) => c.reviewId === rec.due!.id && c.outcome === undefined))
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
  const tutorBox = rec && (
    <form
      className="ask"
      onSubmit={(e) => {
        e.preventDefault()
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
        <button className="card intro" onClick={setting}>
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
      {rec ? (
        <>
          {recommend}
          {tutorBox}
          <div className="duo">
            <section className="card">
              <header>
                <h2>Цели недели</h2>
                <button className="icon" title="Добавить предмет" onClick={() => editCourse()}>
                  <Plus />
                </button>
              </header>
              <Goals subjects={db.subjects} entries={entries} day={today} open={course} />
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
      ) : (
        welcome
      )}
    </div>
  )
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
            {!!v.steps?.length && (
              <button className="primary" onClick={() => show('graph')}>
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
            <button className="outline" onClick={() => show('method')}>
              Методика
            </button>
            <button className="outline" onClick={() => show('rule')}>
              Правила
            </button>
            <button className="outline" onClick={() => noteMode(!personalNote)}>
              <BookOpen />
              Конспект
            </button>
          </div>
        </header>
        {recommend}
        {tutorBox}
        {desktop && !demo && <MaterialStatus subject={v} edit={() => editCourse(true)} />}
        {desktop && !demo && library(v)}
        <StudyPlan
          key={v.id}
          subject={v}
          chats={db.chats}
          edit={() => {
            show('route')
          }}
          start={(step, pending) => (pending ? resume(pending) : launch(v, undefined, '', step))}
          toggle={(step) =>
            updateSubject(v, { steps: v.steps?.map((x) => (x.id === step.id ? { ...x, done: !x.done } : x)) })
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
                    const pending = db.chats.find((x) => x.reviewId === d.id && x.outcome === undefined)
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
        <section className="card">
          <header>
            <h2>История занятий</h2>
            <button className="link" onClick={() => launch(v)}>
              <Plus />
              Новое занятие
            </button>
          </header>
          {db.chats
            .filter((c) => c.subject === v.id)
            .map((c) => (
              <button key={c.id} className="listitem" onClick={() => open(c.id)}>
                <div className="flex left clip">
                  <b>{c.title}</b>
                  <small>
                    {dateText(c.date)} · {c.outcome === undefined ? 'Не завершено' : outcomes[c.outcome]}{' '}
                    {c.summary ? ' · ' + c.summary : ''}
                  </small>
                </div>
                <ChevronRight />
              </button>
            ))}
        </section>
      </div>
    )
  }
  function archive(v: Subject, title: string, body: string) {
    const item = ref.current.subjects.find((x) => x.id === v.id)!
    const exists = item.readings?.find((r) => r.kind === 'lesson' && r.body === body)
    if (exists) return exists.id
    const reading = { id: uid(), kind: 'lesson' as const, at: Date.now(), title, body }
    return updateSubject(item, { readings: [reading, ...(item.readings || [])] }) ? reading.id : ''
  }
  function library(v: Subject, compact = false) {
    return (
      <Library
        key={v.id}
        subject={v}
        compact={compact}
        options={{
          archive: (title, body) => archive(v, title, body),
          model: online && models.length ? model : '',
          blocked: !!loading,
          generationName,
          settings: setting,
        }}
      />
    )
  }
  const report = chat && timeReport(chat, entries)
  const lesson = isLesson && (
    <div className="lesson">
      <header>
        <div className="flex clip">
          <h2 className="clip">{chat.title}</h2>
          <small>
            {chat.date} · {duration(entries.filter((e) => e.chat === chat.id).reduce((a, e) => a + e.ms, 0))}
          </small>
        </div>
        <button className="icon" title="Стек рекурсии" onClick={() => show('stack')}>
          <Layers />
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
              {chat.outcome === undefined && (
                <div className="row">
                  {(chat.fresh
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
            <div className={m.role} key={i}>
              {m.role === 'assistant' ? (
                <>
                  <Rich text={m.content} />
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
                    key={chat.id + ':' + i}
                    subject={s}
                    text={m.content}
                    model={!demo && online && models.length ? model : ''}
                    generationName={generationName}
                    blocked={!!loading}
                    settings={setting}
                    archive={(title, body) => archive(s, title, body)}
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
                  {s.steps?.find((t) => !t.done) && (
                    <small>Дальше · {s.steps.find((t) => !t.done)?.title}</small>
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
          <textarea
            aria-label="Сообщение"
            maxLength={30000}
            placeholder="Спроси о теме или вставь своё решение…"
            value={chat.draft}
            onChange={(e) => updateChat(chat, { draft: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send(chat, s)
              }
            }}
          />
          <div className="row">
            <Import
              add={(t) => {
                if (t.length + chat.draft.length > 30000) return alert('Ограничение: 30 000 знаков.')
                updateChat(chat, { draft: chat.draft + '\n' + t })
              }}
            />
            <button className="link" onClick={setting}>
              {demo ? 'Демо · без ИИ' : models.find((x) => x.slug === model)?.name || 'Подключить ChatGPT'}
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
                disabled={!chat.draft.trim() || !!loading}
                onClick={() => send(chat, s)}
              >
                <ArrowUp />
              </button>
            )}
          </div>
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
            <textarea
              aria-label="Конспект"
              value={s.note}
              placeholder="Пиши здесь или добавь ответ тьютора…"
              onChange={(e) => {
                updateSubject(s, { note: e.target.value })
                noteStatus(folderMode ? 'Сохраняем в папке…' : 'Сохранено локально')
              }}
            />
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
              if (!confirm('Сохранить обе версии в локальном конспекте?')) return
              updateSubject(s, {
                note: [s.note, conflict.text].filter(Boolean).join('\n\n---\n\n'),
                file: conflict.text === null ? undefined : { base: conflict.text, at: Date.now() },
              })
              setConflict(undefined)
              noteStatus('Сверь текст перед записью.')
            }}
          >
            Объединить локально
          </button>
        </details>
      )}
      {advanced &&
        (folder ? (
          <button className="outline" onClick={() => sync(s, true)}>
            {folderMode ? 'Сохранить сейчас' : 'Записать в Obsidian'}
          </button>
        ) : (
          !demo && (
            <button className="link" onClick={setting}>
              Подключить Obsidian
            </button>
          )
        ))}
    </section>
  )
  const q = query.toLowerCase()
  const found = (...a: (string | undefined)[]) => a.join(' ').toLowerCase().includes(q)
  const settings = (
    <div className="stack">
      <div>
        <h3>ChatGPT · подписка</h3>
        <p>
          При отправке вопроса в OpenAI уйдут контекст этого предмета, итоги последних занятий (или фрагменты
          переписки), материалы и начало конспекта. На повторе с нуля — без конспекта и истории. Доступ к чату
          ChatGPT не нужен.
        </p>
      </div>
      {demo ? (
        <button className="outline" onClick={toggle}>
          Вернуться в личное пространство
        </button>
      ) : desktop ? (
        <>
          {!!models.length && (
            <label>
              Модель чата
              <select
                value={model}
                onChange={(e) => {
                  choose(e.target.value)
                  save('model', e.target.value)
                }}
              >
                {!model && <option value="">Выбрать</option>}
                {models.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!!models.length && <small>HTML-конспекты и итоги: {generationName}</small>}
          {loading ? (
            <button className="outline" onClick={() => action('cancel')}>
              Отменить запрос
            </button>
          ) : (
            <div className="row">
              <button className="primary" onClick={() => ai('login')}>
                {online ? 'Войти заново' : 'Continue with ChatGPT'}
              </button>
              {online && (
                <button className="outline" onClick={() => ai('logout')}>
                  Выйти
                </button>
              )}
              <button className="link" onClick={() => action('link', 'https://chatgpt.com/settings/usage')}>
                Лимиты <ExternalLink />
              </button>
            </div>
          )}
          <div>
            <h3>Хранилище · {folderMode ? 'Obsidian' : 'На этом Mac'}</h3>
            <p>
              {folderMode
                ? folder
                : 'Выбери папку Forma в Obsidian, чтобы открывать и сохранять там весь учебный профиль.'}
            </p>
          </div>
          <button
            className="outline"
            disabled={!!timer || !!loading}
            onClick={async () => {
              const r = await action('workspace', { op: 'change' })
              if (r.error) fail(r.error)
            }}
          >
            {folderMode ? 'Сменить папку' : 'Подключить папку Obsidian'}
          </button>
          {(timer || loading) && (
            <small>Поставь занятие на паузу и дождись ответа преподавателя, чтобы сменить папку.</small>
          )}
          {folderMode && folder && <VaultProfile key={folder} blocked={!!timer || !!loading} />}
        </>
      ) : (
        <p>Подключение доступно в приложении для Mac.</p>
      )}
      {error && <div role="alert">{error}</div>}
      <button
        className="outline"
        onClick={() => {
          show('route')
        }}
      >
        Маршрут
      </button>
      <button className="outline" onClick={() => show('rule')}>
        Правила преподавателя
      </button>
      {!demo && (
        <button className="link" onClick={toggle}>
          Открыть демо-профиль
        </button>
      )}
    </div>
  )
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
                {page === 0 ? (
                  main
                ) : page === 3 && s ? (
                  subjectPage(s)
                ) : (
                  <Calendar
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
        </div>
      </div>
      {modal === 'settings' && dialog('Настройки', settings)}
      {modal === 'course' && (
        <Course
          allowSources={desktop && !demo}
          s={editing ? s : undefined}
          close={close}
          today={today}
          submit={(v) => {
            if (editing) updateSubject(v, v)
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
      {modal === 'finish' && chat && s && (
        <Finish
          generationName={generationName}
          close={close}
          today={today}
          chat={chat}
          subject={s}
          step={stepForChat(s, chat)}
          entries={db.entries}
          model={!demo && online && models.length && !loading ? model : ''}
          submit={(c, due, completed, note, next) => {
            if (apply((d) => saveReview(d, c, due, completed, note, next))) visit(3, c.subject)
          }}
        />
      )}
      {modal === 'graph' && s?.steps?.length ? (
        <PlanGraph
          subject={s}
          chats={db.chats}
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
            updateSubject(s, { steps })
            close()
          }}
          generate={
            !demo && online && model && models.length
              ? async (steps, focus) => {
                  if (loading) return { error: 'Дождись завершения текущего запроса.' }
                  busy('plan')
                  try {
                    return await action('ask', {
                      model,
                      materialSubject: s.id,
                      materialQuery: s.goal + ' ' + focus,
                      messages: planRequest(ref.current, s, steps, today, focus),
                    })
                  } finally {
                    busy('')
                  }
                }
              : undefined
          }
        />
      )}
      {modal === 'stack' && dialog('Стек рекурсии', <Stack />)}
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
                .filter((v) => found(v.name, v.note, v.goal))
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
              {db.chats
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
