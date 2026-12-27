import { PracticeRequest } from './PracticeRequest.tsx'
import { MaterialFields, useMaterials } from './Materials.tsx'
import { GenerationStatus } from './GenerationStatus.tsx'
import { action } from './platform.ts'
import { reviewRequest, parseReview, type Review } from './wrapup.ts'
import { timeReport, clockText } from './timing.ts'
import { useState, useRef, useEffect, type FormEvent } from 'react'
import {
  clash,
  local,
  minute,
  midnight,
  shift,
  monday,
  plan,
  uid,
  type Step,
  type Subject,
  type Entry,
  type Due,
  type Chat,
  outcomes,
} from './domain.ts'
import { Modal, Import } from './ui.tsx'
type Close = { close: () => void }
const text = (d: FormData, key: string) => String(d.get(key) || '').trim()
export function Course({
  allowSources,
  s,
  close,
  submit,
  today,
}: { allowSources: boolean; s?: Subject; submit: (v: Subject) => void; today: string } & Close) {
  const g = s && plan(s, today),
    [enabled, toggle] = useState(!!g?.days),
    [source, setSource] = useState(s?.source || '')
  const [id] = useState(() => s?.id || uid())
  const materials = useMaterials(id, allowSources, !!s)
  async function send(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const d = new FormData(ev.currentTarget)
    const goal = text(d, 'goal')
    if (!goal) return alert('Укажи цель обучения.')
    const name = text(d, 'name') || goal.slice(0, 40)
    const week = monday(today),
      plans = [
        ...(s?.plans || []).filter((x) => x.week !== week),
        { week, minutes: +text(d, 'minutes'), days: +text(d, 'days') },
      ].sort((a, b) => a.week.localeCompare(b.week))
    if (!(await materials.commit())) return
    submit({
      note: '',
      rule: '',
      id,
      ...s,
      name,
      goal,
      source,
      plans,
    })
  }
  return (
    <Modal
      title={s ? 'Настройки предмета' : 'Новый предмет'}
      close={() => {
        if (!materials.busy) close()
      }}
    >
      <form onSubmit={send}>
        <label>
          Чему хочешь научиться?
          <textarea
            required
            autoFocus
            name="goal"
            defaultValue={s?.goal}
            placeholder="Например, решать задачи на динамическое программирование"
            maxLength={700}
          />
        </label>
        <label>
          Название в меню
          <input name="name" placeholder="По умолчанию — из цели" defaultValue={s?.name} maxLength={60} />
        </label>
        <small>Подход к занятиям подбирается по цели. Его можно уточнить позже в разделе «Методика».</small>
        <label className="row">
          <input type="checkbox" checked={enabled} onChange={() => toggle(!enabled)} /> Недельная цель
        </label>
        {enabled && (
          <div className="row">
            <label>
              Минут в день
              <input
                name="minutes"
                type="number"
                min="1"
                max="720"
                defaultValue={g?.minutes || 30}
                required
              />
            </label>
            <label>
              Любых дней в неделю
              <input name="days" type="number" min="1" max="7" required defaultValue={g?.days || 4} />
            </label>
          </div>
        )}
        {allowSources && <MaterialFields state={materials} />}
        <details open={!!source}>
          <summary>Текст и программа вручную</summary>
          <p>До 8 000 знаков. Ссылки из этого поля не загружаются.</p>
          <textarea value={source} maxLength={8000} onChange={(e) => setSource(e.target.value)} />
          <Import
            add={(t) => (t.length > 8000 ? alert('Выберите фрагмент до 8 000 знаков') : setSource(t))}
          />
        </details>
        <button className="primary" disabled={materials.busy}>
          {materials.busy ? 'Проверяю материалы…' : s ? 'Сохранить' : 'Создать предмет'}
        </button>
      </form>
    </Modal>
  )
}
export function Log({
  close,
  entry,
  subjects,
  day,
  subject,
  rows,
  submit,
  remove,
}: {
  entry?: Entry
  subjects: Subject[]
  day: string
  subject: string
  rows: Entry[]
  submit: (e: Entry) => void
  remove: (e: Entry) => void
} & Close) {
  const [error, setError] = useState(''),
    [date, dateSet] = useState(entry?.date || day)
  function send(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const d = new FormData(ev.currentTarget),
      clock = text(d, 'time'),
      start = clock ? +new Date(date + 'T' + clock) : undefined
    const e = {
      id: entry?.id || uid(),
      subject: text(d, 'subject'),
      date,
      start,
      ms: +text(d, 'ms') * minute,
      type: text(d, 'type'),
      text: text(d, 'text'),
      chat: entry?.chat,
    }
    if (start !== undefined && (start + e.ms > Date.now() || start < midnight(date)))
      return setError('Проверь время начала и окончания.')
    if (rows.some((x) => clash(x, e) === 'yes'))
      return setError('Этот интервал уже занят. Исправь время или отредактируй запись в календаре.')
    if (
      rows.some((x) => clash(x, e) === 'maybe') &&
      !confirm('В этот день уже есть занятие без точных границ. Это отдельное время?')
    )
      return
    submit(e)
  }
  return (
    <Modal title={entry ? 'Изменить время' : 'Добавить занятие'} close={close}>
      <form onSubmit={send}>
        <label>
          Предмет
          <select name="subject" defaultValue={entry?.subject || subject}>
            {subjects
              .filter((s) => !entry?.chat || entry.subject === s.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
        <div className="row">
          <label>
            Дата
            <input
              type="date"
              name="date"
              value={date}
              max={local(Date.now())}
              onChange={(e) => dateSet(e.target.value)}
              required
            />
          </label>
          <label>
            Начало · необязательно
            <input
              type="time"
              step="1"
              name="time"
              defaultValue={entry?.start ? new Date(entry.start).toTimeString().slice(0, 8) : ''}
            />
          </label>
        </div>
        <div className="row">
          <label>
            Длительность, мин
            <input
              name="ms"
              type="number"
              min="1"
              max="1440"
              defaultValue={entry ? Math.max(1, Math.round(entry.ms / minute)) : 30}
              required
            />
          </label>
          <label>
            Вид занятия
            <select name="type" defaultValue={entry?.type}>
              {(entry?.chat ? ['Таймер'] : ['Практика', 'Преподаватель', 'Курс', 'Чтение', 'Другое']).map(
                (t) => (
                  <option key={t}>{t}</option>
                ),
              )}
            </select>
          </label>
        </div>
        <label>
          Заметка
          <input name="text" defaultValue={entry?.text} maxLength={300} placeholder="Что получилось?" />
        </label>
        {error && <div role="alert">{error}</div>}
        <button className="primary">Сохранить</button>
        {entry && (
          <button
            type="button"
            className="danger"
            onClick={() => confirm('Удалить запись о времени? История чата сохранится.') && remove(entry)}
          >
            Удалить запись
          </button>
        )}
      </form>
    </Modal>
  )
}
type FinishProps = {
  chats: Chat[]
  generationName: string
  chat: Chat
  step?: Step
  subject: Subject
  entries: Entry[]
  model: string
  today: string
  submit: (c: Chat, due?: Due, completed?: Step, note?: string, next?: string, homework?: string) => void
} & Close
export function Finish(props: FinishProps) {
  const { chat, step, subject, entries, model, close } = props
  const auto =
    !!model &&
    chat.messages.some((m) => m.role === 'user') &&
    chat.messages.some((m) => m.role === 'assistant')
  const [asking, wait] = useState(false)
  const [pending, busy] = useState(auto),
    [review, fill] = useState<Review>(),
    [error, fail] = useState('')
  const request = useRef(0)
  async function generate() {
    const id = ++request.current
    busy(true)
    fail('')
    try {
      const r = await action('ask', {
        model,
        purpose: 'wrapup',
        messages: reviewRequest(chat, subject, entries, step, props.chats),
      })
      if (request.current !== id) return
      if (!r.answer) {
        fail(r.error || 'Нет ответа тьютора.')
        return
      }
      fill(parseReview(r.answer, chat, subject, entries))
    } catch {
      if (request.current === id) fail('Не удалось разобрать итог тьютора.')
    } finally {
      if (request.current === id) busy(false)
    }
  }
  function cancel() {
    request.current++
    if (pending) void action('cancel')
    busy(false)
  }
  useEffect(() => {
    if (auto) void generate()
    return () => {
      request.current++
    }
  }, [])
  return (
    <Modal
      title="Завершить занятие"
      close={() => {
        if (asking) return
        cancel()
        close()
      }}
    >
      {pending ? (
        <div className="answer-preview">
          <b role="status">Тьютор подводит итоги…</b>
          <small>{props.generationName}</small>
          <GenerationStatus />
          <small>Проверяет результаты и готовит конспект, следующий шаг и повтор. Таймер остановлен.</small>
          <button className="outline" onClick={cancel}>
            Заполнить вручную
          </button>
        </div>
      ) : (
        <>
          {error && <p role="alert">{error} Можно заполнить вручную.</p>}
          {auto && !review && !asking && (
            <button className="link" onClick={generate}>
              Подготовить итог с ИИ
            </button>
          )}
          <FinishForm {...props} review={review} asking={asking} wait={wait} />
        </>
      )}
    </Modal>
  )
}
function FinishForm({
  chat,
  step,
  submit,
  today,
  review,
  entries,
  subject,
  model,
  asking,
  wait,
}: FinishProps & { review?: Review; asking: boolean; wait: (v: boolean) => void }) {
  const [assignment, edit] = useState(review?.homework || '')
  const [customize, expand] = useState(false)
  const [result, set] = useState(review?.outcome ?? 0),
    [repeat, toggle] = useState(!!review?.repeat || (review?.outcome ?? 0) > 1)
  const report = timeReport({ ...chat, taskGroups: review?.taskGroups }, entries)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (asking) return
        const d = new FormData(e.currentTarget),
          title = text(d, 'title') || chat.title
        submit(
          { ...chat, title, outcome: result, summary: text(d, 'summary'), taskGroups: review?.taskGroups },
          repeat
            ? {
                id: uid(),
                subject: chat.subject,
                chat: chat.id,
                title: text(d, 'due') || title,
                date: text(d, 'date'),
                moves: 0,
                done: false,
                fresh: d.has('fresh'),
              }
            : undefined,
          d.has('completed') ? step : undefined,
          text(d, 'note'),
          text(d, 'next'),
          text(d, 'homework'),
        )
      }}
    >
      <div className="time-report">
        <b>Время занятия · {clockText(report.lessonSeconds)}</b>
        {report.tasks.map((t) => (
          <div key={t.name}>
            <span>{t.name}</span>
            <b>{clockText(t.seconds)}</b>
          </div>
        ))}
        <small>
          {report.tasks.length
            ? 'По таймеру между заданием и ответом · мин:сек. Включает чтение и работу вне Forma.'
            : 'Нет отдельных замеров по задачам.'}
        </small>
      </div>
      {review && (
        <small>
          Тьютор заполнил итог. Проверь и сохрани всё одной кнопкой. До сохранения конспект и маршрут не
          изменятся.
        </small>
      )}
      <label>
        Тема
        <input name="title" defaultValue={review?.title || chat.title} maxLength={160} />
      </label>
      <label>
        Итог практики
        <select
          value={result}
          onChange={(e) => {
            set(+e.target.value)
            toggle(+e.target.value > 1)
          }}
        >
          {outcomes.map((o, i) => (
            <option key={o} value={i}>
              {o}
            </option>
          ))}
        </select>
      </label>
      <label>
        Что запомнить для следующего занятия?
        <textarea
          name="summary"
          placeholder="Выводы, ошибки, следующий шаг"
          defaultValue={review?.summary}
          maxLength={1200}
        />
      </label>
      {step && !step.done && (
        <label className="row">
          <input type="checkbox" name="completed" defaultChecked={!!review?.complete} />
          Отметить тему «{step.title}» пройденной
        </label>
      )}
      {review?.next && (
        <label>
          Добавить тему в маршрут · очисти, чтобы пропустить
          <input name="next" defaultValue={review.next} maxLength={140} />
        </label>
      )}
      {model &&
        !chat.interview &&
        chat.messages.length > 0 &&
        !subject.homework?.some((t) => t.chatId === chat.id && t.source === 'agent') && (
          <div className="hw-practice">
            {!customize ? (
              <button type="button" className="link" onClick={() => expand(true)}>
                {assignment ? 'Уточнить домашку' : 'Попросить домашку'}
              </button>
            ) : (
              <PracticeRequest
                lesson={{ ...chat, summary: review?.summary, taskGroups: review?.taskGroups }}
                subject={subject}
                model={model}
                text={assignment}
                change={edit}
                pending={asking}
                wait={wait}
              />
            )}
            {(review?.homework || customize) && (
              <label>
                Домашка от ИИ · один пункт на строку. Очисти, чтобы пропустить
                <textarea
                  name="homework"
                  rows={3}
                  maxLength={6000}
                  minLength={8}
                  disabled={asking}
                  value={assignment}
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
            )}
          </div>
        )}
      {review?.note && (
        <label>
          В конец конспекта · очисти, чтобы пропустить
          <textarea name="note" rows={5} defaultValue={review.note} maxLength={4000} />
        </label>
      )}
      <label className="row">
        <input type="checkbox" checked={repeat} onChange={(e) => toggle(e.target.checked)} />
        Вернуться к задаче
      </label>
      {repeat && (
        <>
          <label>
            Что сделать
            <input name="due" defaultValue={review?.repeat} placeholder={chat.title} maxLength={160} />
          </label>
          <label>
            Не раньше
            <input
              name="date"
              type="date"
              min={today}
              defaultValue={shift(today, review?.days ?? 2)}
              required
            />
          </label>
          <label className="row">
            <input type="checkbox" name="fresh" defaultChecked />
            Начать с нуля, без старого решения
          </label>
        </>
      )}
      <button className="primary" disabled={asking || (!!assignment.trim() && assignment.trim().length < 8)}>
        Сохранить итог
      </button>
    </form>
  )
}
