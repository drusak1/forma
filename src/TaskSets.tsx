import { useEffect, useState } from 'react'
import type { Subject } from './domain.ts'
import { action } from './platform.ts'
import { mapPrompt, parseMapping, parseSet, splitTask, type Exercise } from './taskSet.ts'
import type { Source } from './homework.ts'
import { LessonTasks } from './LessonTasks.tsx'
import type { DzDraft, LessonTask } from './lessonDz.ts'
export function TaskLink({ text }: { text: string }) {
  const { url, label } = splitTask(text)
  return url ? (
    <button
      className="link"
      title={url}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void action('link', url)
      }}
    >
      {label} ↗
    </button>
  ) : (
    <span>{text}</span>
  )
}
export function Sources({
  course,
  draft,
  model,
  blocked,
  save,
  assign,
}: {
  course: Subject
  draft: DzDraft
  model: string
  blocked: boolean
  save: (r: LessonTask[], due: string) => void
  assign: (rows: Exercise[], due: string, source: Source) => void
}) {
  const [list, switchList] = useState(!!draft.list)
  return (
    <>
      <div className="row">
        <button aria-pressed={!list} className={!list ? 'primary' : ''} onClick={() => switchList(false)}>
          Материалы уроков
        </button>
        <button aria-pressed={list} className={list ? 'primary' : ''} onClick={() => switchList(true)}>
          Список задач и ссылок
        </button>
      </div>
      <div hidden={list}>{!list && <LessonTasks course={course} draft={draft} save={save} />}</div>
      <div hidden={!list}>
        <TaskSets course={course} draft={draft} model={model} blocked={blocked} assign={assign} />
      </div>
    </>
  )
}
function TaskSets({
  course,
  draft,
  model,
  blocked,
  assign,
}: {
  course: Subject
  draft: DzDraft
  model: string
  blocked: boolean
  assign: (rows: Exercise[], due: string, source: Source) => void
}) {
  const [names, list] = useState<string[]>([]),
    [text, write] = useState(''),
    [name, title] = useState(''),
    [due, date] = useState(draft.due),
    [source, from] = useState<Source>('agent'),
    [error, warn] = useState(''),
    [info, say] = useState(''),
    [rows, show] = useState<Exercise[]>([]),
    [busy, wait] = useState(''),
    [unmapped, filter] = useState(false)
  const steps = course.steps || [],
    chosen = rows.filter((r) => r.lesson),
    groups = Array.from(new Set(rows.map((r) => r.group)))
  function reset(value: string) {
    show([])
    write(value)
    warn('')
    say('')
    filter(false)
  }
  useEffect(() => {
    let stale = false
    void action('task-sets', { op: 'list' }).then((r) => {
      if (stale) return
      const names = r.setNames || []
      list(names)
      const prompt = draft.prompt?.toLowerCase() || ''
      const matching = names.filter((n) => prompt.includes(n.replace(/\.\w+$/, '').toLowerCase()))
      if (draft.setFiles?.length) {
        wait('Читаю вложения…')
        void action('homework-text', { subject: course.id, fileIds: draft.setFiles, forTasks: true }).then(
          (r) => {
            if (stale) return
            wait('')
            if (!r.value) return warn(r.error || 'Не удалось прочитать список.')
            reset(r.value)
            parse(r.value)
          },
        )
      } else if (draft.list && draft.prompt?.includes('\n')) {
        const body = draft.prompt.split('\n').slice(1).join('\n')
        reset(body)
        parse(body)
      } else if (draft.list && matching.length === 1) void read(matching[0])
    })
    return () => {
      stale = true
    }
  }, [])
  function parse(t: string) {
    try {
      const p = parseSet(t, course)
      show(p.rows)
      filter(false)
      warn('')
      say(
        `Новых задач: ${p.rows.length} · повторов или отмеченных: ${p.skipped} · некорректных строк: ${p.invalid}`,
      )
    } catch (e) {
      warn((e as Error).message)
    }
  }
  async function read(filename: string) {
    if (!filename) return
    wait('Читаю список…')
    const r = await action('task-sets', { op: 'read', name: filename })
    wait('')
    if (!r.value) return warn(r.error || 'Список пуст.')
    title(filename.replace(/\.\w+$/, ''))
    reset(r.value)
    parse(r.value)
  }
  async function store() {
    wait('Сохраняю список…')
    const r = await action('task-sets', { op: 'save', name: name.trim(), text })
    wait('')
    if (!r.setNames) return warn(r.error || 'Проверь имя списка.')
    list(r.setNames)
    say('Список сохранён на этом Mac. Домашка не менялась.')
    warn('')
  }
  async function ai() {
    warn('')
    try {
      const todo = rows.filter((r) => !r.manual),
        suggestions = new Map<Exercise, string>()
      for (let i = 0; i < todo.length; i += 50) {
        const portion = todo.slice(i, i + 50)
        wait(`Сопоставляю с планом: ${i + 1}–${i + portion.length} из ${todo.length}…`)
        const r = await action('ask', { model, messages: mapPrompt(steps, portion) })
        if (!r.answer) throw Error(r.error || 'Нет ответа от ИИ.')
        parseMapping(r.answer, steps, portion.length).forEach((id, j) => suggestions.set(portion[j], id))
      }
      show(rows.map((r) => ({ ...r, lesson: suggestions.get(r) ?? r.lesson })))
      filter(false)
    } catch {
      warn('Не удалось проверить ответ ИИ. Сохранил прежний выбор.')
    } finally {
      wait('')
    }
  }
  const choose = (test: (r: Exercise) => boolean, lesson: string) =>
    show(rows.map((r) => (test(r) ? { ...r, lesson, manual: true } : r)))
  const options = steps.map((s, i) => (
    <option value={s.id} key={s.id}>
      {i + 1}. {s.short || s.title}
    </option>
  ))
  return (
    <fieldset disabled={!!busy} className="task-set">
      {names.length > 0 && (
        <div className="row">
          {names.map((n) => (
            <button key={n} onClick={() => read(n)}>
              {n.replace(/\.\w+$/, '')}
            </button>
          ))}
        </div>
      )}
      {!rows.length ? (
        <>
          <label>
            Одна задача на строку · заголовок раздела — ##
            <textarea
              aria-label="Список задач"
              rows={4}
              maxLength={200000}
              placeholder={'## Тема из плана\nЗадание или название https://…'}
              value={text}
              onChange={(e) => reset(e.target.value)}
            />
          </label>
          <label>
            Или загрузить TXT / Markdown
            <input
              type="file"
              accept=".txt,.md"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                if (f.size > 800000) return warn('Слишком большой файл.')
                title(f.name.replace(/\.\w+$/, ''))
                try {
                  reset(await f.text())
                } catch {
                  warn('Не удалось прочитать файл.')
                }
              }}
            />
          </label>
          <button disabled={!text.trim()} onClick={() => parse(text)}>
            Подобрать уроки
          </button>
        </>
      ) : (
        <button className="link" onClick={() => reset(text)}>
          Изменить список
        </button>
      )}
      {text.trim() && (
        <details>
          <summary>Сохранить подборку на Mac для других уроков</summary>
          <input
            placeholder="Название подборки"
            value={name}
            onChange={(e) => title(e.target.value)}
            maxLength={80}
          />
          <button disabled={!name.trim()} onClick={store}>
            Сохранить список
          </button>
        </details>
      )}
      {rows.length > 0 && (
        <small>
          Черновик по текущему плану. Задачи без урока не будут добавлены. В каждой группе можно изменить урок
          для отдельных задач.
        </small>
      )}
      {info && <small>{info}</small>}
      {error && <small role="alert">{error}</small>}
      {busy && <small role="status">{busy}</small>}
      {!steps.length ? (
        <b>В этом предмете пока нет уроков. Список можно сохранить и распределить после создания плана.</b>
      ) : (
        !!rows.length && (
          <>
            <div className="row">
              <button onClick={ai} disabled={!model || blocked || rows.every((r) => r.manual)}>
                Распределить с ИИ
              </button>
              <small>
                {!model ? 'Подключи ИИ для смыслового подбора. ' : ''}В ИИ уйдут темы плана, разделы и
                названия задач, без адресов и переписки. Ручной выбор не меняется.
              </small>
            </div>
            <b>
              По урокам: {chosen.length} из {rows.length} · без урока: {rows.length - chosen.length}
            </b>
            <label className="row">
              <input type="checkbox" checked={unmapped} onChange={(e) => filter(e.target.checked)} />
              Только без урока
            </label>
            <div className="bot-files">
              {groups.map((g) => {
                const items = rows.filter((r) => r.group === g && (!unmapped || !r.lesson))
                if (!items.length) return null
                return (
                  <details key={g} open={groups.length === 1}>
                    <summary>
                      {g || 'Без раздела'} · {items.length}
                    </summary>
                    <label>
                      Всем видимым задачам раздела
                      <select
                        aria-label={`Раздел ${g}`}
                        value="-"
                        onChange={(e) => choose((r) => items.includes(r), e.target.value)}
                      >
                        <option disabled value="-">
                          Выбрать урок…
                        </option>
                        <option value="">Не назначать</option>
                        {options}
                      </select>
                    </label>
                    {items.map((r) => (
                      <div className="set-pair" key={r.url || r.label}>
                        <TaskLink text={r.label + (r.url ? ' ' + r.url : '')} />
                        <select
                          aria-label={`Урок для ${r.label}`}
                          value={r.lesson}
                          onChange={(e) => choose((v) => v === r, e.target.value)}
                        >
                          <option value="">Не назначать</option>
                          {options}
                        </select>
                      </div>
                    ))}
                  </details>
                )
              })}
            </div>
            <div className="row">
              <label>
                Источник
                <select value={source} onChange={(e) => from(e.target.value as Source)}>
                  <option value="agent">ИИ</option>
                  <option value="teacher">Преподаватель</option>
                </select>
              </label>
              <label>
                Срок
                <input type="date" value={due} onChange={(e) => date(e.target.value)} />
              </label>
            </div>
            <button className="primary" disabled={!chosen.length} onClick={() => assign(chosen, due, source)}>
              Добавить задач: {chosen.length} · уроков: {new Set(chosen.map((t) => t.lesson)).size}
            </button>
          </>
        )
      )}
    </fieldset>
  )
}
