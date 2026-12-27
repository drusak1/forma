import { PracticeRequest } from './PracticeRequest.tsx'
import { TaskLink } from './TaskSets.tsx'
import { useState } from 'react'
import { ClipboardList, Paperclip, Plus, X } from 'lucide-react'
import { dateText, uid, type Subject, type Chat } from './domain.ts'
import { action } from './platform.ts'
import { Modal } from './ui.tsx'
import {
  homeworkRows,
  checklist,
  markPart,
  checklistProgress,
  taskLines,
  sourceLabel,
  quickDue,
  validDate,
  extractionRequest,
  parseAssignment,
  type Homework,
  type Source,
} from './homework.ts'
import './homework.css'

export type HomeworkStart = { subject?: string; text?: string; chat?: Chat; draft?: string; home?: string }
const deadline = (t: Homework, today: string) =>
  !t.due
    ? 'Без срока'
    : t.done
      ? dateText(t.due)
      : t.due < today
        ? `Просрочено · ${dateText(t.due)}`
        : t.due === today
          ? 'Сегодня'
          : `До ${dateText(t.due)}`
export function HomeworkReminder({
  subjects,
  today,
  show,
}: {
  subjects: Subject[]
  today: string
  show: () => void
}) {
  const pending = homeworkRows(subjects)
  if (!pending.length) return null
  const { task, subject } = pending[0]
  return (
    <button className="card hw-reminder" onClick={show}>
      <ClipboardList />
      <span>
        <b>Домашка · {pending.length} не выполнено</b>
        <small className="clip">
          {subject.name} · {sourceLabel[task.source]} ·{' '}
          {task.items ? `${checklistProgress(task)} · ${task.items.find((x) => !x.done)?.text}` : task.text}
        </small>
      </span>
      <strong className={task.due && task.due < today ? 'hw-overdue' : ''}>{deadline(task, today)}</strong>
    </button>
  )
}

type Editor = { task: Homework; subject: string; existing: boolean; lesson?: Chat; single?: boolean }
function editor(subject: string, text: string, today: string, lesson?: Chat): Editor {
  return {
    subject,
    lesson,
    existing: false,
    task: {
      id: uid(),
      text,
      done: false,
      created: Date.now(),
      source: lesson ? 'agent' : 'teacher',
      due: quickDue(text, today) || undefined,
      chatId: lesson?.id,
    },
  }
}
export function HomeworkBoard({
  subjects,
  today,
  start,
  lessonTasks,
  model,
  blocked,
  localFiles,
  save,
  close,
  chats,
  open,
}: {
  subjects: Subject[]
  today: string
  lessonTasks?: (id: string) => void
  start: HomeworkStart
  model: string
  blocked: boolean
  localFiles: boolean
  save: (id: string, task: Homework, remove?: boolean) => boolean
  close: () => void
  chats: Chat[]
  open: (id: string) => void
}) {
  const [course, filter] = useState(start.subject || ''),
    [source, pick] = useState<Source | ''>(''),
    [status, view] = useState<'open' | 'done' | 'all'>('open')
  const assigned =
    start.chat &&
    subjects
      .find((s) => s.id === start.chat?.subject)
      ?.homework?.find((t) => t.chatId === start.chat?.id && t.source === 'agent')
  const [form, edit] = useState<Editor | undefined>(() =>
    assigned && start.chat
      ? {
          subject: start.chat.subject,
          lesson: start.chat,
          task: assigned,
          existing: true,
          single: !assigned.items,
        }
      : start.text !== undefined || start.chat
        ? editor(start.subject || subjects[0].id, start.text || '', today, start.chat)
        : undefined,
  )
  const [error, warn] = useState(''),
    [busy, wait] = useState(''),
    [suggestion, preview] = useState<{ text: string; due: string; local?: boolean }>()
  const rows = homeworkRows(subjects, source, status, course)
  const task = form?.task
  const lines = task ? taskLines(task.text, !!task.chatId && task.source === 'agent') : []
  function change(patch: Partial<Homework>) {
    if (form)
      edit({
        ...form,
        single: patch.text !== undefined ? false : form.single,
        task: { ...form.task, ...patch },
      })
    warn('')
    preview(undefined)
  }
  function back() {
    if (busy) return
    if (start.text !== undefined || start.chat) return close()
    edit(undefined)
    warn('')
    preview(undefined)
  }
  function finish(remove = false) {
    if (!form || !task || busy) return
    if (!remove && task.weekly && (!task.due || task.due < today))
      return warn('Для повтора укажи первый срок: сегодня или позже.')
    if (!remove && task.due && !validDate(task.due)) return warn('Проверь срок.')
    const text = task.text.trim() || task.files?.map((x) => x.name).join(', ') || ''
    if (!remove && (!text || text.length > 6000))
      return warn('Укажи задание до 6000 знаков или прикрепи материал.')
    if (remove && !confirm('Удалить задание из списка? Исходные файлы останутся на месте.')) return
    if (!save(form.subject, checklist(task, text, !form.single && !!task.text.trim()), remove))
      return warn('Не удалось сохранить задание.')
    if (!form.existing) {
      pick('')
      view('open')
      if (course) filter(form.subject)
    }
    back()
  }
  async function attach() {
    if (!task) return
    wait('files')
    warn('')
    const reply = await action('homework-pick')
    wait('')
    if (reply.error) return warn(reply.error)
    if (reply.homeworkFiles) {
      const files = [...(task.files || []), ...reply.homeworkFiles]
      if (files.length > 4) return warn('До 4 файлов на задание.')
      change({ files })
    }
  }
  const documents = task?.files?.filter((f) => /\.(?:docx?|md|txt|pdf)$/i.test(f.name)) || []
  async function extract() {
    if (!form || !task || busy) return
    wait('document')
    warn('')
    preview(undefined)
    try {
      const r = await action('homework-text', { subject: form.subject, fileIds: documents.map((f) => f.id) })
      if (!r.value) return warn(r.error || 'Не удалось прочитать файл.')
      const text = [task.text.trim(), r.value].filter(Boolean).join('\n')
      if (text.length > 6000)
        return warn('Вместе с текстом задания больше 6000 знаков. Оставь только нужные пункты.')
      preview({ local: true, text, due: quickDue(text, today) })
    } finally {
      wait('')
    }
  }
  async function parse() {
    if (!form || form.lesson || !task || busy || blocked || !model) return
    wait('ai')
    warn('')
    preview(undefined)
    const messages = extractionRequest(task.text, today)
    try {
      const reply = await action('ask', {
        purpose: 'homework',
        model,
        subject: form.subject,
        fileIds: task.files?.length ? task.files.map((x) => x.id) : undefined,
        messages,
      })
      if (!reply.answer) return warn(reply.error || 'Не удалось получить ответ.')
      const parsed = parseAssignment(reply.answer)
      preview(parsed)
    } catch {
      warn('Не удалось выделить задание. Уточни условие или сохрани его вручную.')
    } finally {
      wait('')
    }
  }
  async function reveal(subject: string, id: string) {
    const reply = await action('homework-show', { subject, id })
    warn(reply.error || '')
  }
  const shortcut = start.text !== undefined || !!start.chat
  const inferred = task && !task.due ? quickDue(task.text, today) : ''
  return (
    <Modal
      title={
        form?.lesson
          ? 'Домашка по уроку'
          : form
            ? form.existing
              ? 'Изменить задание'
              : 'Новая домашка'
            : 'Домашние задания'
      }
      close={() => {
        if (!busy) close()
      }}
    >
      <section className="hw-board stack">
        {form?.lesson && task ? (
          <form
            className="hw-practice"
            onSubmit={(e) => {
              e.preventDefault()
              finish()
            }}
          >
            <b>
              {subjects.find((s) => s.id === form.subject)?.name} · {form.lesson.title}
            </b>
            <PracticeRequest
              subject={subjects.find((s) => s.id === form.subject)!}
              lesson={form.lesson}
              text={task.text}
              model={model}
              blocked={blocked}
              pending={!!busy}
              wait={(v) => wait(v ? 'practice' : '')}
              change={(text) => change({ text })}
            />
            <label>
              Задание · по одной задаче на строку
              <textarea
                name="homework"
                rows={3}
                value={task.text}
                maxLength={6000}
                disabled={!!busy}
                placeholder="Здесь появятся задачи. Можно написать свои."
                onChange={(e) => change({ text: e.target.value })}
              />
            </label>
            {lines.length > 1 && <small>Пунктов в чек-листе: {lines.length}</small>}
            <details open={!!task.due || !!task.weekly || undefined}>
              <summary>Срок и повторение</summary>
              <label>
                Срок (необязательно)
                <input
                  type="date"
                  max="9999-12-31"
                  disabled={!!busy}
                  value={task.due || ''}
                  onChange={(e) => change({ due: e.target.value || undefined })}
                />
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  disabled={!!busy}
                  checked={!!task.weekly}
                  onChange={(e) => change({ weekly: e.target.checked || undefined })}
                />
                Повторять каждую неделю
              </label>
            </details>
            <div className="row">
              <button className="primary flex" disabled={!!busy || !task.text.trim()}>
                {assigned ? 'Сохранить изменения' : 'Сохранить задание'}
              </button>
              <button type="button" className="link" onClick={back} disabled={!!busy}>
                Отмена
              </button>
            </div>
          </form>
        ) : form && task ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              finish()
            }}
          >
            <div className="hw-filters">
              <label>
                Предмет
                <select
                  value={form.subject}
                  disabled={form.existing || !!busy}
                  onChange={(e) => {
                    edit({ ...form, subject: e.target.value })
                    preview(undefined)
                  }}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Кто задал
                <select
                  value={task.source}
                  disabled={!!task.chatId || !!busy}
                  onChange={(e) => change({ source: e.target.value as Source })}
                >
                  <option value="teacher">Преподаватель</option>
                  <option value="agent">ИИ</option>
                </select>
              </label>
            </div>
            <label>
              Что сделать
              <textarea
                rows={4}
                maxLength={6000}
                disabled={!!busy}
                placeholder="Например: надо сделать Reading и Writing. Можно вставить список, по пункту на строку."
                value={task.text}
                onChange={(e) => change({ text: e.target.value })}
              />
            </label>
            {!!lines.length && (
              <div className="hw-parts">
                <label className="row">
                  <input
                    type="checkbox"
                    checked={!form.single}
                    disabled={!!busy}
                    onChange={() => edit({ ...form, single: !form.single })}
                  />{' '}
                  Разбить на пункты · {lines.length}
                </label>
                {!form.single && (
                  <>
                    <ol>
                      {lines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      className="link"
                      disabled={!!busy}
                      onClick={() => change({ text: lines.join('\n') })}
                    >
                      Редактировать по строкам
                    </button>
                  </>
                )}
              </div>
            )}
            <label>
              Срок (необязательно)
              <input
                type="date"
                disabled={!!busy}
                max="9999-12-31"
                value={task.due || ''}
                onChange={(e) => change({ due: e.target.value || undefined })}
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                disabled={!!busy}
                checked={!!task.weekly}
                onChange={(e) => change({ weekly: e.target.checked || undefined })}
              />
              Повторять каждую неделю
            </label>
            {task.weekly && (
              <small>
                После срока появится новое задание на тот же день недели. Прошлые отметки сохранятся.
              </small>
            )}
            {inferred && (
              <button
                className="link"
                type="button"
                disabled={!!busy}
                onClick={() => change({ due: inferred })}
              >
                Поставить срок из текста · {dateText(inferred)}
              </button>
            )}
            {task.text.length > 6000 && (
              <small>Сократи задание до 6000 знаков. Исходный черновик пока сохранён.</small>
            )}
            {task.files?.map((f) => (
              <div key={f.id} className="row">
                <button type="button" className="link flex" onClick={() => reveal(form.subject, f.id)}>
                  {f.name}
                </button>
                <button
                  type="button"
                  className="icon"
                  title="Открепить файл"
                  disabled={!!busy}
                  onClick={() => change({ files: task.files?.filter((x) => x.id !== f.id) })}
                >
                  <X />
                </button>
              </div>
            ))}
            {localFiles && (
              <>
                <button
                  type="button"
                  className="outline"
                  disabled={!!busy || task.files?.length === 4}
                  onClick={attach}
                >
                  <Paperclip />
                  Прикрепить материалы
                </button>
                <small>
                  DOC, DOCX, PDF, JPG, PNG, TXT, MD · до 4 файлов по 12 МБ. Ссылки на оригиналы работают на
                  этом Mac. Сохранение не отправляет их в ИИ.
                </small>
              </>
            )}
            {!!documents.length && (
              <button type="button" className="outline" disabled={!!busy} onClick={extract}>
                Взять текст из документов
              </button>
            )}
            {model && (
              <>
                <button
                  type="button"
                  className="outline"
                  disabled={!!busy || blocked || (!task.text.trim() && !task.files?.length)}
                  onClick={parse}
                >
                  {busy === 'ai' ? 'Готовлю…' : 'Извлечь задание и срок с ИИ'}
                </button>
                <small>
                  Только при разборе в ChatGPT уйдут текст выше и содержимое прикреплённых файлов. Текстовый
                  PDF — до 24 страниц.
                </small>
              </>
            )}
            {busy === 'ai' && (
              <button type="button" className="link" onClick={() => void action('cancel')}>
                Отменить запрос
              </button>
            )}
            {suggestion && (
              <div className="hw-suggestion">
                <b>
                  {suggestion.local ? 'Текст из документов · локально' : 'Предложение ИИ'} · проверь перед
                  сохранением
                </b>
                <p>{suggestion.text}</p>
                <small>{suggestion.due ? `Срок: ${suggestion.due}` : 'Срок не найден'}</small>
                <div className="row">
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      change({ text: suggestion.text, due: task.due || suggestion.due || undefined })
                    }
                  >
                    Использовать
                  </button>
                  <button type="button" className="link" onClick={() => preview(undefined)}>
                    Отклонить
                  </button>
                </div>
              </div>
            )}
            {shortcut && <small>Откроется в списке домашних заданий. Сообщение в чат не отправляется.</small>}
            <div className="row">
              <button
                className="primary flex"
                disabled={
                  !!busy ||
                  !!suggestion ||
                  (!task.text.trim() && !task.files?.length) ||
                  task.text.length > 6000
                }
              >
                Сохранить задание
              </button>
              <button type="button" className="link" disabled={!!busy} onClick={back}>
                Отмена
              </button>
              {form.existing && (
                <button type="button" className="danger" disabled={!!busy} onClick={() => finish(true)}>
                  Удалить
                </button>
              )}
            </div>
          </form>
        ) : (
          <>
            <div className="hw-filters">
              <label>
                Предмет
                <select value={course} onChange={(e) => filter(e.target.value)}>
                  <option value="">Все предметы</option>
                  {subjects.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Статус
                <select value={status} onChange={(e) => view(e.target.value as typeof status)}>
                  <option value="open">Не выполнено</option>
                  <option value="done">Выполнено</option>
                  <option value="all">Все задания</option>
                </select>
              </label>
            </div>
            <div className="row hw-sources" role="group" aria-label="Источник домашки">
              {(['', 'teacher', 'agent'] as const).map((k) => (
                <button key={k} className="outline" aria-pressed={source === k} onClick={() => pick(k)}>
                  {k ? sourceLabel[k] : 'Все'}
                </button>
              ))}
            </div>
            <button
              className="primary"
              onClick={() => {
                warn('')
                edit(editor(course || subjects[0].id, '', today))
              }}
            >
              <Plus />
              Добавить задание
            </button>
            {lessonTasks && (
              <button
                className="outline"
                onClick={() => lessonTasks(course || (subjects.length === 1 ? subjects[0].id : ''))}
              >
                <Paperclip />
                ДЗ по урокам
              </button>
            )}
            <small>
              Быстрый ввод: напиши «ДЗ: …» в поле вопроса или в чате. Задание останется открытым до твоей
              отметки.
            </small>
            {!rows.length && <p>По этим фильтрам заданий нет.</p>}
            {rows.map(({ subject, task: t }) => {
              const origin =
                t.chatId && chats.find((c) => c.id === t.chatId && c.subject === subject.id && !c.archived)
              return (
                <article className="hw-task" key={t.id}>
                  <div className="row">
                    <small className="flex">
                      {subject.name} · {sourceLabel[t.source]}
                    </small>
                    <b className={!t.done && t.due && t.due < today ? 'hw-overdue' : ''}>
                      {t.weekly && 'Еженедельно · '}
                      {deadline(t, today)}
                    </b>
                  </div>
                  {t.lessonIds?.map((id) => {
                    const i = subject.steps?.findIndex((step) => step.id === id) ?? -1
                    return i < 0 ? null : (
                      <small key={id}>
                        Урок {i + 1} · {subject.steps?.[i].title}
                      </small>
                    )
                  })}
                  {t.files?.map((f) => (
                    <button
                      key={f.id}
                      className="link"
                      title={/\.pdf$/i.test(f.name) ? 'Открыть PDF' : 'Показать в Finder'}
                      onClick={async () => {
                        if (!/\.pdf$/i.test(f.name)) return reveal(subject.id, f.id)
                        const r = await action('homework-open-pdf', { subject: subject.id, id: f.id })
                        warn(r.error || '')
                      }}
                    >
                      <Paperclip />
                      {f.name}
                    </button>
                  ))}
                  {t.items ? (
                    <div className="hw-checklist">
                      <b>Выполнено · {checklistProgress(t)}</b>
                      {t.items.map((row, i) => (
                        <label className="row" key={i}>
                          <input
                            type="checkbox"
                            checked={row.done}
                            onChange={() => save(subject.id, markPart(t, i))}
                          />
                          <TaskLink text={row.text} />
                        </label>
                      ))}
                      <details>
                        <summary>Исходный текст</summary>
                        <p>{t.text}</p>
                      </details>
                    </div>
                  ) : (
                    <p>
                      <TaskLink text={t.text} />
                    </p>
                  )}
                  <div className="row">
                    {t.items ? (
                      <div className="flex" />
                    ) : (
                      <label className="row flex">
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={() => save(subject.id, { ...t, done: !t.done })}
                        />
                        Выполнено
                      </label>
                    )}
                    {origin && (
                      <button className="link" onClick={() => open(origin.id)}>
                        К уроку
                      </button>
                    )}
                    <button
                      className="link"
                      onClick={() => {
                        warn('')
                        edit({ subject: subject.id, task: t, existing: true, single: !t.items })
                      }}
                    >
                      Изменить
                    </button>
                  </div>
                </article>
              )
            })}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </Modal>
  )
}
