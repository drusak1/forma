import { caution } from './habits.ts'
import { Operator } from './Operator.tsx'
import { PracticeImport } from './PracticeImport.tsx'
import { execute, inverse, type Undo } from './assistantAuto.ts'
import { Sources } from './TaskSets.tsx'
import { withExercises, type Exercise } from './taskSet.ts'
import { sheetTasks } from './sheetTasks.ts'
import { type LessonTask } from './lessonDz.ts'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Paperclip, Sparkles, FolderOpen } from 'lucide-react'
import { Modal } from './ui.tsx'
import { dateText, monday, shift, uid, type Entry, type State } from './domain.ts'
import {
  checklist,
  taskLines,
  extractionRequest,
  parseAssignment,
  validDate,
  type HomeworkFile,
} from './homework.ts'
import { weekdays } from './schedule.ts'
import { action } from './platform.ts'
import {
  request,
  interpret,
  propose,
  commitWeeks,
  libraryItems,
  imported,
  type Intent,
  type LibraryScan,
  type LibraryRow,
} from './assistant.ts'
import './assistant.css'
type Props = {
  db: State
  today: string
  entries: Entry[]
  apply: (f: (d: State) => State, operator?: { ticket?: string }) => boolean
  model: string
  blocked: boolean
  close: () => void
  open: (where: string, day?: string) => void
  lessonSubject?: string
  undo: React.MutableRefObject<Undo | null>
}
function Vault({ hint, add }: { hint: string; add: (r: LibraryScan, selection: LibraryRow[]) => void }) {
  const [folder, setFolder] = useState(''),
    [links, setLinks] = useState(false),
    [scan, show] = useState<LibraryScan>(),
    [selection, select] = useState<Map<string, LibraryRow>>(new Map()),
    [status, say] = useState(''),
    [busy, wait] = useState(false),
    [filter, search] = useState(''),
    [limit, more] = useState(60)
  useEffect(() => {
    void action('assistant-sync', { op: 'folder' }).then((r) => setFolder(r.value || ''))
  }, [])
  async function start(reuse = false) {
    wait(true)
    say('')
    show(undefined)
    search('')
    more(60)
    const r = await action('assistant-sync', { op: 'scan', reuse, hint, links })
    wait(false)
    if (!r.syncScan) {
      say(r.error || 'Выбор отменён.')
      return
    }
    const result = r.syncScan
    show(result)
    setFolder(result.folder)
    select(new Map())
  }
  const matches =
    scan?.rows.filter((r) =>
      (r.path + ' ' + r.title + ' ' + (r.url || '')).toLowerCase().includes(filter.toLowerCase()),
    ) || []
  const items = Array.from(selection.values()),
    books = items.filter((r) => r.kind === 'book').length
  return (
    <div className="bot-panel">
      <b>Obsidian → Книги и статьи</b>
      <small>
        Выбери папку библиотеки, а не весь диск. Только чтение, включая вложенные папки. Ничего не удалю,
        сайты и ИИ не запрашиваю. Выбранную папку запомню на Mac.
      </small>
      <label className="row">
        <input
          type="checkbox"
          checked={links}
          disabled={busy}
          onChange={(e) => {
            setLinks(e.target.checked)
            show(undefined)
          }}
        />
        Включить HTTPS-ссылки из Markdown
      </label>
      <div className="row">
        <button disabled={busy} className="outline" onClick={() => start()}>
          <FolderOpen />
          Выбрать папку
        </button>
        {folder && (
          <>
            <button disabled={busy} className="link" onClick={() => start(true)}>
              Проверить «{folder}»
            </button>
            <button
              disabled={busy}
              onClick={async () => {
                await action('assistant-sync', { op: 'forget' })
                setFolder('')
                show(undefined)
              }}
            >
              Забыть папку
            </button>
          </>
        )}
      </div>
      {busy && <small role="status">Сверяю файлы с обеими библиотеками…</small>}
      {status && <small>{status}</small>}
      {scan && (
        <>
          <b>
            Новых: {scan.rows.length} · Повторов: {scan.duplicates} · Пропущено: {scan.skipped}
          </b>
          {scan.limited && <small>Проверена только часть папки. Выбери папку поменьше.</small>}
          {!!scan.rows.length && (
            <>
              <small>
                Проверь назначение по имени и размеру. Для больших PDF доступна только «Книга». Файлы с новым
                содержимым добавляются отдельно.
              </small>
              <input
                aria-label="Поиск по найденному"
                placeholder="Название или папка"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
              <div className="row">
                <button
                  className="link"
                  onClick={() =>
                    select(
                      new Map([
                        ...selection,
                        ...matches.map((r) => [r.token, selection.get(r.token) || r] as const),
                      ]),
                    )
                  }
                >
                  Выбрать найденные · {matches.length}
                </button>
                <button onClick={() => select(new Map())}>Снять все</button>
              </div>
              <div className="bot-files">
                {matches.slice(0, limit).map((r) => {
                  const pick = selection.get(r.token)
                  return (
                    <div className="row" key={r.token}>
                      <input
                        type="checkbox"
                        aria-label={r.title}
                        checked={!!pick}
                        onChange={(e) => {
                          const n = new Map(selection)
                          if (e.target.checked) n.set(r.token, r)
                          else n.delete(r.token)
                          select(n)
                        }}
                      />
                      <div className="flex">
                        {r.title}
                        <small>
                          {r.path} · {r.url || `${r.count} стр.`} {r.done ? '· Прочитано' : ''}
                        </small>
                      </div>
                      {r.url ? (
                        'Ссылка'
                      ) : (
                        <select
                          disabled={r.bookOnly}
                          aria-label={'Раздел ' + r.title}
                          value={pick?.kind || r.kind}
                          onChange={(e) =>
                            select(
                              new Map(selection).set(r.token, {
                                ...r,
                                kind: e.target.value === 'article' ? 'article' : 'book',
                              }),
                            )
                          }
                        >
                          <option value="article">Статья</option>
                          <option value="book">Книга</option>
                        </select>
                      )}
                    </div>
                  )
                })}
                {matches.length > limit && <button onClick={() => more(limit + 60)}>Показать ещё</button>}
              </div>
              <button className="primary" disabled={!items.length} onClick={() => add(scan, items)}>
                Добавить · книг {books}, статей {items.length - books}
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}
export function Assistant({
  db,
  today,
  entries,
  apply,
  model,
  blocked,
  close,
  open,
  undo,
  lessonSubject,
}: Props) {
  // Both transcripts live for one opening of the assistant, even if the user switches tools.
  const log = useRef<string[]>([])
  const [turns, setTurns] = useState<import('./operator.ts').Turn[]>([])
  const [agent, switchMode] = useState(lessonSubject === undefined)
  const [direct, enable] = useState(() => localStorage.getItem('assistant.execute.v1') === 'on'),
    [mapping, permit] = useState(false),
    [sheetAI, allowSheets] = useState(false),
    [text, write] = useState(''),
    [draft, set] = useState<Intent | undefined>(
      lessonSubject === undefined
        ? undefined
        : { type: 'lessons', subject: lessonSubject, filter: '', ambiguous: false, due: '' },
    ),
    [files, attach] = useState<HomeworkFile[]>([]),
    [busy, wait] = useState(''),
    [error, warn] = useState(''),
    [last, saved] = useState<{ where: string; day?: string }>(),
    [remote, ai] = useState(false)
  const subjects = db.subjects.filter((s) => !s.archived),
    end = useRef<HTMLDivElement>(null),
    course = subjects.find((s) => s.id === (draft && 'subject' in draft ? draft.subject : ''))
  const weeks = draft?.type === 'calendar' ? propose(db, today, entries, draft) : []
  const add = (q: string, r: string) => {
    log.current = [...log.current, q, r].slice(-30)
  }
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [draft?.type, last, error, log.current.length])
  function success(message: string, where: string, day?: string) {
    set(undefined)
    attach([])
    warn('')
    saved({ where, day })
    add('', message)
  }
  function revert() {
    const op = undo.current
    if (!op || busy) return
    try {
      if (!apply(op.restore)) return
      undo.current = null
      saved(undefined)
      warn('')
      add('Отменить последнее действие', 'Отменено: ' + op.label)
      write('')
    } catch (e) {
      warn((e as Error).message)
    }
  }
  async function submit(q: string) {
    q = q.trim()
    if (undo.current && !files.length && /^отмени(?:ть)?(?: последнее действие)?[.!]?$/iu.test(q))
      return revert()
    if ((!q && !files.length) || busy || (remote && blocked)) return
    warn('')
    saved(undefined)
    let next = request(q, db, today, !!files.length, draft)
    if (
      files.length &&
      files.every((f) => /\.(?:md|txt)$/i.test(f.name)) &&
      /урок|темам|спис(?:ка|ок)|распредел/i.test(q)
    ) {
      const intent = request(q, db, today, false, draft)
      if (intent.type === 'lessons') next = { ...intent, list: true, setFiles: files.map((f) => f.id) }
    }
    if (
      next.type === 'lessons' &&
      next.vault &&
      draft?.type === 'lessons' &&
      draft.vault &&
      draft.subject === next.subject &&
      draft.prompt === q
    ) {
      write('')
      warn('Поиск уже открыт. Если не хватает файла, выбери другую папку курса.')
      return
    }
    const local = next
    if (
      remote &&
      (!direct || next.type === 'ask') &&
      model &&
      !blocked &&
      q &&
      next.type !== 'sync' &&
      next.type !== 'lessons' &&
      !files.length &&
      !/(?:obsidian|file:|обсиди|\/Users\/)/i.test(q)
    ) {
      wait('Уточняю запрос…')
      const r = await action('ask', {
        model,
        messages: [
          {
            role: 'developer',
            content:
              'Ты диспетчер Forma. Не выполняй действий. Определи одно намерение и верни только JSON. Для календаря {"type":"calendar","subject":"id","days":4,"minutes":30,"weeks":4,"next":false}; для домашки {"type":"homework","subject":"id","text":"пункты через перенос строки","due":"YYYY-MM-DD или пустая строка"}; для библиотеки Obsidian {"type":"sync"}; при неоднозначности {"type":"ask"}. Для ДЗ 1-2-3-4 верни четыре отдельные строки. Не выдумывай задания, сроки или id. Неизвестный subject оставь пустым. Ничего не удаляй и не обещай выполнения.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              today,
              request: q,
              subjects: subjects.map(({ id, name }) => ({ id, name })),
            }),
          },
        ],
      })
      wait('')
      try {
        if (!r.answer) throw Error()
        next = interpret(r.answer, db, today)
      } catch {
        return warn('ИИ не вернул понятного предложения. Попробуй без ИИ.')
      }
    }
    if (direct && next.type !== 'ask' && local.type !== 'ask') {
      wait('Выполняю команду…')
      try {
        const result = await execute(
          q,
          next,
          db,
          today,
          entries,
          files,
          action,
          mapping && !blocked ? model : '',
          sheetAI && !blocked ? model : '',
        )
        if (result) {
          const update = result.update
          if (update) {
            let op: Undo | null = null
            if (
              !apply((current) => {
                const changed = update(current)
                op = inverse(current, changed, result.where + ' · ' + q.split('\n')[0].slice(0, 75))
                return changed
              })
            )
              return warn('Не удалось сохранить изменения.')
            undo.current = op
          }
          set(undefined)
          attach([])
          write('')
          saved({ where: result.where, day: result.day })
          add(q, result.message)
          return
        }
      } catch (e) {
        warn(
          e instanceof Error && e.message.length < 180 && !/JSON/i.test(e.message)
            ? e.message
            : 'Не удалось проверить результат. Изменения не сохранены.',
        )
        return
      } finally {
        wait('')
      }
    }
    add(
      q || 'Материалы для домашки',
      next.type === 'ask'
        ? next.message
        : next.type === 'sync'
          ? 'Сначала сравню библиотеку.'
          : next.type === 'lessons'
            ? next.vault
              ? 'Сверяю подключённые задания и соседние листки в папках практики. Новые привязки сохраню после проверки.'
              : 'Выбери материалы уроков или список задач. До подтверждения ничего не назначу.'
            : next.type === 'calendar'
              ? 'Проверь расписание. Уже назначенные занятия оставлю на месте.'
              : 'Проверь пункты, предмет и срок. Пока ничего не сохранено.',
    )
    write('')
    set(next)
  }
  async function pick() {
    wait('Выбери материалы…')
    const r = await action('homework-pick')
    wait('')
    if (r.error) return warn(r.error)
    if (!r.homeworkFiles) return
    if (files.length + r.homeworkFiles.length > 4) return warn('До четырёх вложений.')
    attach([...files, ...r.homeworkFiles])
    warn('')
    if (draft?.type !== 'homework' && !text.trim()) write('ДЗ: ')
  }
  async function extract() {
    if (draft?.type !== 'homework' || !course || !model || blocked) return
    wait('Разбираю материал…')
    const r = await action('ask', {
      model,
      purpose: 'homework',
      subject: course.id,
      fileIds: files.map((f) => f.id),
      messages: extractionRequest(draft.text, today),
    })
    wait('')
    try {
      const info = parseAssignment(r.answer || '')
      set({ ...draft, text: info.text, due: info.due || draft.due })
      warn('')
    } catch {
      warn(r.error || 'Задание не распознано. Введи пункты вручную.')
    }
  }
  function record() {
    if (!course || !draft) return
    warn('')
    if (draft.type === 'calendar' && weeks.length) {
      try {
        if (apply((d) => commitWeeks(d, draft, weeks)))
          success(
            `${course.name}: цель ${draft.days} дн. в неделю. Новых занятий: ${weeks.reduce((n, w) => n + w.added.length, 0)}. Продлено: ${weeks.reduce((n, w) => n + w.extended.length, 0)}.`,
            'Календарь',
            weeks.flatMap((w) => w.added.map((i) => shift(w.schedule.week, i)))[0] || draft.start,
          )
      } catch (e) {
        warn((e as Error).message)
      }
      return
    }
    if (draft.type !== 'homework') return
    const body = draft.text.trim() || files.map((x) => x.name).join(', ')
    if (!body || body.length > 6000 || (draft.due && !validDate(draft.due)))
      return warn('Проверь текст задания и срок.')
    if (
      course.homework?.some(
        (t) =>
          !t.done &&
          t.text === body &&
          (t.due || '') === draft.due &&
          JSON.stringify(t.files || []) === JSON.stringify(files),
      )
    )
      return warn('Такое открытое задание уже есть.')
    const task = checklist(
      {
        id: uid(),
        text: body,
        source: 'teacher',
        due: draft.due || undefined,
        done: false,
        created: Date.now(),
        files: files.length ? files : undefined,
      },
      body,
      !!draft.text.trim(),
    )
    if (
      apply((d) => ({
        ...d,
        subjects: d.subjects.map((s) =>
          s.id === course.id ? { ...s, homework: [task, ...(s.homework || [])] } : s,
        ),
      }))
    )
      success(
        `${course.name}: добавил домашку от преподавателя · пунктов ${task.items?.length || 1}.`,
        'Домашка',
      )
  }
  function assign(rows: Exercise[], due: string, source: import('./homework.ts').Source) {
    if (!course || busy) return
    if (due && !validDate(due)) return warn('Проверь срок.')
    try {
      if (
        apply((d) => {
          const current = d.subjects.find((s) => s.id === course.id && !s.archived)
          if (!current) throw Error()
          const next = withExercises(current, rows, due, source)
          return { ...d, subjects: d.subjects.map((s) => (s.id === course.id ? next : s)) }
        })
      )
        success(
          `${course.name}: задач ${rows.length}, уроков ${new Set(rows.map((r) => r.lesson)).size}.`,
          'Домашка',
        )
    } catch {
      warn('План или домашка изменились. Открой подбор заново.')
    }
  }
  async function addLessons(rows: LessonTask[], due: string) {
    if (!course || busy) return
    if (due && !validDate(due)) return warn('Проверь срок.')
    warn('')
    wait('Сверяю вложения…')
    try {
      const r = await action('homework-lessons', {
        op: 'prepare',
        subject: course.id,
        groups: rows.map((g) => g.links.map((l) => l.item)),
      })
      if (sheetAI && !blocked) wait('Сопоставляю упражнения с уроками…')
      const result = await sheetTasks(course, rows, r, due, action, sheetAI && !blocked ? model : '')
      if (
        apply((d) => {
          const current = d.subjects.find((s) => s.id === course.id && !s.archived)
          if (
            !current ||
            JSON.stringify([current.steps, current.homework]) !==
              JSON.stringify([course.steps, course.homework])
          )
            throw Error('План или домашка изменились. Повтори подбор.')
          return {
            ...d,
            subjects: d.subjects.map((s) => (s === current ? { ...s, homework: result.next.homework } : s)),
          }
        })
      )
        success(result.message, 'Домашка')
    } catch (e) {
      warn(
        e instanceof Error && !/JSON/i.test(e.message) && e.message.length < 180
          ? e.message
          : 'Проверь план и повтори выбор заданий.',
      )
    } finally {
      wait('')
    }
  }
  async function sync(scan: LibraryScan, rows: LibraryRow[]) {
    warn('')
    if (rows.reduce((n, r) => n + (r.count || 1), 0) > 280000)
      return warn('Выбери меньше файлов за один раз.')
    const items = libraryItems(rows),
      test = imported(db, items)
    if ([test.looseArticles, test.readerBooks].some((a) => new Blob([JSON.stringify(a)]).size > 8000000))
      return warn('Не хватает места в библиотеке. Выбери меньше файлов.')
    wait('Проверяю оригиналы и копирую…')
    const r = await action('assistant-sync', {
      op: 'store',
      id: scan.id,
      items: rows.map(({ token, kind }) => ({ token, kind })),
    })
    wait('')
    if (!r.syncStored) return warn(r.error || 'Не удалось сохранить файлы.')
    const books = items.filter((i) => i.book).length
    if (apply((d) => imported(d, items)))
      success(
        `Добавил книг: ${books}, статей и ссылок: ${items.length - books}. Оригиналы не изменялись.`,
        books ? 'Книги' : 'Статьи',
      )
    else warn('Профиль не сохранён. Запусти проверку повторно.')
  }
  if (agent)
    return (
      <Operator
        {...{ today, db, model, blocked, entries, apply, undo, close, direct, enable, open, turns }}
        setTurns={(next) => {
          if (!next.length) log.current = []
          setTurns(next)
        }}
        back={() => switchMode(false)}
      />
    )
  return (
    <Modal
      title="Ассистент"
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="forma-assistant">
        <div className="bot-log">
          <div className="row">
            <strong className="flex">Что сделать в Forma?</strong>
            <button className="primary" disabled={!!busy} onClick={() => switchMode(true)}>
              <Sparkles />
              Вернуться в чат
            </button>
          </div>
          <label className="row">
            <input
              type="checkbox"
              checked={direct}
              disabled={!!busy}
              onChange={(e) => {
                enable(e.target.checked)
                permit(false)
                allowSheets(false)
                localStorage.setItem('assistant.execute.v1', e.target.checked ? 'on' : 'off')
              }}
            />
            Выполнять сразу
          </label>
          <small>
            {direct
              ? 'Понятные команды сохраняю сразу. Уточню неоднозначные. Можно отменить последнее автодействие до перезапуска, пока данные не изменились.'
              : 'Предложу изменения. Сохраняю только после подтверждения.'}
          </small>
          {direct && model && (
            <label className="row">
              <input
                type="checkbox"
                checked={mapping}
                disabled={!!busy || blocked}
                onChange={(e) => permit(e.target.checked)}
              />
              Распределять с ИИ в этом чате · названия задач, разделов и тем плана без URL
            </label>
          )}
          {model && (
            <label className="row">
              <input
                type="checkbox"
                checked={sheetAI}
                disabled={!!busy || blocked}
                onChange={(e) => allowSheets(e.target.checked)}
              />
              Разбирать листки с ИИ в этом чате · отправлять до 900 знаков каждого упражнения и темы выбранных
              уроков. Без ИИ — локальные чек-листы по привязкам.
            </label>
          )}
          <div className="row">
            {[
              'Синк Obsidian',
              'ДЗ из материалов уроков',
              'ДЗ из списка задач',
              'ДЗ 1-2-3-4',
              'Алго 4 раза в неделю',
            ].map((q) => (
              <button className="outline" key={q} disabled={!!busy} onClick={() => write(q)}>
                {q}
              </button>
            ))}
          </div>
          {log.current.map(
            (m, i) =>
              m && (
                <div className={i % 2 ? 'reply' : 'prompt'} key={i}>
                  {m}
                </div>
              ),
          )}
          {last && (
            <button className="link" onClick={() => open(last.where, last.day)}>
              Открыть · {last.where}
            </button>
          )}
          {undo.current && (
            <div className="row">
              <button disabled={!!busy} className="outline" onClick={revert}>
                Отменить последнее действие
              </button>
            </div>
          )}
          <fieldset disabled={!!busy}>
            {draft?.type === 'sync' && <Vault key={draft.hint} hint={draft.hint} add={sync} />}
            {draft && 'subject' in draft && (
              <div className="bot-panel">
                {!subjects.length ? (
                  <b>Сначала создай предмет.</b>
                ) : (
                  <label>
                    Предмет
                    <select
                      value={draft.subject}
                      onChange={(e) => set({ ...draft, subject: e.target.value })}
                    >
                      <option value="">Выбери предмет…</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {draft.type === 'lessons' ? (
                  course &&
                  (draft.vault ? (
                    <PracticeImport
                      key={JSON.stringify(draft)}
                      course={course}
                      draft={draft}
                      model={model}
                      blocked={blocked}
                      save={addLessons}
                    />
                  ) : (
                    <Sources
                      model={model}
                      blocked={blocked}
                      assign={assign}
                      key={JSON.stringify(draft)}
                      course={course}
                      draft={draft}
                      save={addLessons}
                    />
                  ))
                ) : draft.type === 'homework' ? (
                  <>
                    <label>
                      Преподаватель · по одному пункту на строку
                      <textarea
                        maxLength={6000}
                        rows={4}
                        value={draft.text}
                        onChange={(e) => set({ ...draft, text: e.target.value })}
                      />
                    </label>
                    <div className="row">
                      <label>
                        Срок
                        <input
                          type="date"
                          value={draft.due}
                          onChange={(e) => set({ ...draft, due: e.target.value })}
                        />
                      </label>
                      <small>Пунктов: {taskLines(draft.text).length || 1}</small>
                    </div>
                    {!!files.length && model && (
                      <>
                        <small>Только по кнопке ниже ИИ получит текст задания и выбранные файлы.</small>
                        <button className="outline" disabled={!course || blocked} onClick={extract}>
                          Извлечь пункты и срок с ИИ
                        </button>
                      </>
                    )}
                    <button
                      className="primary"
                      disabled={!course || (!draft.text.trim() && !files.length)}
                      onClick={record}
                    >
                      Добавить домашку
                    </button>
                  </>
                ) : (
                  <>
                    <div className="row">
                      <label>
                        С недели
                        <select
                          value={draft.start}
                          onChange={(e) => set({ ...draft, start: e.target.value })}
                        >
                          {[0, 7, 14, 21].map((n) => {
                            const d = shift(monday(today), n)
                            return (
                              <option key={d} value={d}>
                                {dateText(d)}
                              </option>
                            )
                          })}
                        </select>
                      </label>
                      {(['days', 'minutes', 'weeks'] as const).map((k, i) => (
                        <label key={k}>
                          {['Раз в неделю', 'Минут', 'Недель'][i]}
                          <input
                            type="number"
                            min="1"
                            max={[7, 1440, 12][i]}
                            value={draft[k] || ''}
                            onChange={(e) => set({ ...draft, [k]: +e.target.value })}
                          />
                        </label>
                      ))}
                    </div>
                    <small>Доступные дни · без выбора подходят все</small>
                    <div className="row">
                      {weekdays.map((d, i) => (
                        <button
                          key={i}
                          aria-pressed={draft.preferred.includes(i)}
                          className={draft.preferred.includes(i) ? 'primary' : 'outline'}
                          onClick={() =>
                            set({
                              ...draft,
                              preferred: draft.preferred.includes(i)
                                ? draft.preferred.filter((v) => v !== i)
                                : [...draft.preferred, i],
                            })
                          }
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                    {course && weeks.length > 0 && (
                      <p>{caution(db, today, course.id, draft.days, draft.minutes, draft.start)}</p>
                    )}
                    {weeks.map((w) => (
                      <div key={w.schedule.week}>
                        <b>{dateText(w.schedule.week)} · </b>
                        {w.added
                          .map((i) => weekdays[i] + ' ' + dateText(shift(w.schedule.week, i)))
                          .join(', ') || 'без новых занятий'}
                        {!!w.extended.length && (
                          <small>
                            {' '}
                            · Продлить до {draft.minutes} мин:{' '}
                            {w.extended.map((i) => dateText(shift(w.schedule.week, i))).join(', ')}
                          </small>
                        )}
                        {w.missing > 0 && (
                          <small>Не помещается: {w.missing}. Проверь дни и дневной лимит.</small>
                        )}
                      </div>
                    ))}
                    <small>
                      Запишу новые даты и указанные продления. Недельная цель сохранится и после этого периода
                      до следующей смены плана.
                    </small>
                    <button className="primary" disabled={!course || !weeks.length} onClick={record}>
                      Сохранить в календарь
                    </button>
                  </>
                )}
              </div>
            )}
            {draft && draft.type !== 'ask' && (
              <button
                className="link"
                onClick={() => {
                  set(undefined)
                  attach([])
                  warn('')
                }}
              >
                Отменить предложение
              </button>
            )}
          </fieldset>
          {error && <div role="alert">{error}</div>}
          {busy && <small role="status">{busy}</small>}
          <div ref={end} />
        </div>
        <div className="bot-input">
          {files.map((f) => (
            <button
              key={f.id}
              disabled={!!busy}
              onClick={() => {
                attach(files.filter((x) => x.id !== f.id))
                if (draft?.type === 'lessons') set(undefined)
              }}
            >
              {f.name} ×
            </button>
          ))}
          <div className="row">
            <button
              className="icon"
              aria-label="Материалы домашки"
              title="Материалы домашки"
              disabled={
                !!busy || files.length >= 4 || (!!draft && draft.type !== 'homework' && draft.type !== 'ask')
              }
              onClick={pick}
            >
              <Paperclip />
            </button>
            <textarea
              className="flex"
              aria-label="Сообщение ассистенту"
              disabled={!!busy}
              rows={2}
              placeholder="Например: хочу изучать алго 4 раза в неделю"
              maxLength={6000}
              value={text}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void submit(text)
                }
              }}
            />
            <button
              className="primary"
              aria-label="Отправить ассистенту"
              disabled={!!busy || (!text.trim() && !files.length) || (remote && blocked)}
              onClick={() => submit(text)}
            >
              <ArrowUp />
            </button>
          </div>
          {model && !files.length ? (
            <label className="row">
              <input type="checkbox" checked={remote} onChange={(e) => ai(e.target.checked)} />
              <Sparkles />
              {direct ? 'Уточнять непонятные команды с ИИ перед подтверждением' : 'Разобрать с ИИ'} ·
              сообщение, дата, названия и ID предметов
            </label>
          ) : (
            <small>Локальный разбор · папки и файлы не отправляются в ИИ автоматически</small>
          )}
        </div>
      </div>
    </Modal>
  )
}
