import { exercises, attemptKey, type Challenge, type Kind } from './coaching.ts'
import { Analytics } from './Analytics.tsx'
import { local } from './domain.ts'
import { useState } from 'react'
import { ChevronRight, BookMarked } from 'lucide-react'
import { dateText, type State, type Chat, type Subject } from './domain.ts'
import {
  attemptTime,
  decide,
  dimensions,
  evidenceRows,
  forget,
  results,
  skills,
  type Attempt,
  type Proposal,
} from './learning.ts'
import { clockText } from './timing.ts'
import type { useObserver } from './useObserver.ts'
import { Modal, Rich } from './ui.tsx'
import { action } from './platform.ts'
import './practice.css'

type Props = {
  repeat: (q: Challenge) => void
  db: State
  s: Subject
  observer: ReturnType<typeof useObserver>
  model: string
  blocked: boolean
  apply: (f: (d: State) => State) => boolean
  open: (id: string) => void
  settings: () => void
  rules: () => void
}
const tabs = ['Знания', 'Попытки', 'Ошибки', 'Память', 'Аналитика']
export function Practice({ repeat, db, s, observer, model, blocked, apply, open, settings, rules }: Props) {
  const [tab, go] = useState(0),
    [detail, show] = useState(''),
    [edit, editing] = useState(false),
    [filter, search] = useState('')
  const rows = evidenceRows(db, s),
    groups = skills(rows),
    errors = rows.filter((a) => a.error),
    chats = db.chats.filter(
      (c) =>
        c.subject === s.id &&
        !c.archived &&
        !c.interview &&
        c.messages.some((m) => m.role === 'user') &&
        c.messages.some((m) => m.role === 'assistant'),
    )
  const proposals = s.proposals?.filter((p) => chats.some((c) => c.id === p.chat)) || []
  const a = rows.find((a) => a.id === detail),
    c = chats.find((c) => c.id === a?.chat)
  const [lesson, setLesson] = useState(''),
    chosen = chats.find((c) => c.id === lesson) || chats[0]
  const found = (text: string) => text.toLowerCase().includes(filter.trim().toLowerCase())
  function close() {
    show('')
    editing(false)
  }
  function modify(update: (v: Subject) => Subject) {
    if (apply((d) => ({ ...d, subjects: d.subjects.map((v) => (v.id === s.id ? update(v) : v)) }))) close()
  }
  function patch(a: Attempt, changes: Partial<Attempt>) {
    modify((v) => ({
      ...v,
      attempts: v.attempts?.map((x) => (x.id === a.id ? { ...x, ...changes, edited: true } : x)),
    }))
  }
  function proposal(p: Proposal, scope: 'global' | 'subject' | 'reject') {
    if (scope !== 'reject' && (scope === 'global' ? db.rule : s.rule).length + p.text.length >= 2000)
      return alert('Сначала сократи правила преподавателя.')
    apply((d) => decide(d, s.id, p, scope, p.text))
  }
  const repeats = new Map<string, number>()
  for (const a of errors.filter((x) => !x.fixed)) {
    const k = a.error.toLowerCase()
    repeats.set(k, (repeats.get(k) || 0) + 1)
  }
  function attemptRow(a: Attempt) {
    return (
      <button key={a.id} className="listitem" onClick={() => show(a.id)}>
        <div className="left flex">
          <b>
            {tab === 2 && !a.fixed && (repeats.get(a.error.toLowerCase()) || 0) > 1
              ? `${repeats.get(a.error.toLowerCase())}× `
              : ''}
            {tab === 2 ? a.error : a.task}
          </b>
          <small>
            {dateText(a.date)} · {tab === 2 ? a.task + ' · ' : ''}
            {a.skill} · ответ №{a.turn}
          </small>
        </div>
        <small>{tab === 2 && a.fixed ? 'Исправлено' : results[a.result]}</small>
        <ChevronRight />
      </button>
    )
  }
  return (
    <section className="card practice" aria-label="Практика">
      <header>
        <div className="row">
          <BookMarked />
          <h2>Практика</h2>
        </div>
        <small>
          Попыток: {rows.length} · навыков: {groups.length}
        </small>
      </header>
      <div className="practice-tabs row">
        {tabs.map((label, i) => (
          <button
            key={label}
            aria-pressed={i === tab}
            onClick={() => {
              go(i)
              search('')
            }}
          >
            {label}
            {i === 3 && !!proposals.length && ` · ${proposals.length}`}
          </button>
        ))}
      </div>
      {tab === 0 &&
        (groups.length ? (
          <>
            <div className="skill-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Навык</th>
                    {dimensions.map((d) => (
                      <th key={d}>{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.name}>
                      <td>{g.name}</td>
                      {g.axes.map((item, i) => (
                        <td key={i}>
                          {item ? (
                            <button
                              className={'skill-dot level-' + item.result}
                              title={results[item.result] + ' · ' + item.task}
                              aria-label={`${g.name} · ${dimensions[i]} · ${results[item.result]}`}
                              onClick={() => show(item.id)}
                            >
                              {['×', 'Р', 'П', '✓'][item.result]}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>
              Последняя проверка · ✓ сам · П с подсказкой · Р видел решение · × не получилось · — нет данных.
              Нажми на отметку, чтобы увидеть ответ.
            </small>
          </>
        ) : (
          <p>
            Здесь появятся навыки, которые ты показал на практике. Прохождение темы само по себе не
            подтверждает навык.
          </p>
        ))}
      {(tab === 1 || tab === 2) && (
        <>
          <input
            aria-label="Поиск по практике"
            placeholder="Задача, навык или ошибка…"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <div className="practice-list">
            {(tab === 1 ? rows : errors)
              .filter((x) => found(x.task + ' ' + x.skill + ' ' + x.error))
              .map(attemptRow)}
          </div>
          {!(tab === 1 ? rows : errors).length && (
            <p>{tab === 1 ? 'Попыток пока нет.' : 'Нет отмеченных ошибок.'}</p>
          )}
        </>
      )}
      {tab === 4 && <Analytics db={db} s={s} day={local(Date.now())} open={open} />}
      {tab === 3 && (
        <>
          <h3>Общие предпочтения</h3>
          <p>{db.rule || 'Нет общих правил.'}</p>
          <h3>Только для «{s.name}»</h3>
          <p>{s.rule || 'Нет правил предмета.'}</p>
          <button className="link" onClick={rules}>
            Изменить правила
          </button>
          <small>
            Навыки и трудности берутся из попыток этого предмета. Неподтверждённые предпочтения не
            используются как правила.
          </small>
          {proposals.map((p) => (
            <div className="proposal" key={p.chat + p.turn}>
              <b>{p.text}</b>
              <details>
                <summary>Основание · ответ №{p.turn}</summary>
                <Rich text={chats.find((x) => x.id === p.chat)!.messages[p.turn - 1].content} />
              </details>
              <div className="row">
                <button className="outline" onClick={() => proposal(p, 'subject')}>
                  Для предмета
                </button>
                <button className="link" onClick={() => proposal(p, 'global')}>
                  Для всех
                </button>
                <button className="link" onClick={() => proposal(p, 'reject')}>
                  Отклонить
                </button>
              </div>
            </div>
          ))}
          {groups.map((g) => (
            <details key={g.name}>
              <summary>
                {g.name} · {g.items.length}
              </summary>
              {g.items.map(attemptRow)}
            </details>
          ))}
        </>
      )}
      {chosen && (
        <div className="practice-source">
          <div className="row">
            <select
              aria-label="Занятие для анализа"
              className="flex"
              value={chosen.id}
              onChange={(e) => setLesson(e.target.value)}
            >
              {chats.map((x) => (
                <option key={x.id} value={x.id}>
                  {dateText(x.date)} · {x.title}
                </option>
              ))}
            </select>
            <button
              className="outline"
              disabled={blocked || observer.pending(chosen)}
              onClick={() => (model ? observer.analyze(chosen) : settings())}
            >
              {observer.pending(chosen)
                ? 'Анализирую…'
                : !model
                  ? 'Подключить ИИ'
                  : chosen.observation
                    ? 'Повторить анализ'
                    : 'Разобрать занятие'}
            </button>
          </div>
          <small>
            {observer.pending(chosen)
              ? 'Идёт анализ в фоне. Можно продолжать занятие.'
              : chosen.observation?.status === 'ready'
                ? `Проверено до сообщения №${chosen.observation.through}. Попыток: ${rows.filter((a) => a.chat === chosen.id).length}.`
                : chosen.observation
                  ? 'Анализ не завершён. Переписка сохранена.'
                  : 'Для разбора в OpenAI уйдут фрагмент занятия и список навыков этого предмета.'}
          </small>
          {observer.running === chosen.id && (
            <button className="link" onClick={() => action('cancel-observer')}>
              Остановить анализ
            </button>
          )}
        </div>
      )}
      {a && c && (
        <Modal title={a.task} close={close}>
          {edit ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget),
                  skill = String(f.get('skill')).trim(),
                  reason = String(f.get('reason')).trim()
                if (skill && reason)
                  patch(a, {
                    skill,
                    reason,
                    result: Number(f.get('result')),
                    error: String(f.get('error')).trim(),
                    axes: f.getAll('axes').map(Number),
                  })
              }}
            >
              <label>
                Навык
                <input name="skill" defaultValue={a.skill} required maxLength={100} />
              </label>
              <label>
                Результат
                <select aria-label="Результат" name="result" defaultValue={a.result}>
                  {results.map((r, i) => (
                    <option value={i} key={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              {dimensions.slice(0, 3).map((d, i) => (
                <label className="row" key={d}>
                  <input type="checkbox" name="axes" value={i} defaultChecked={a.axes.includes(i)} />
                  {d}
                </label>
              ))}
              <label>
                Что проверено
                <textarea name="reason" defaultValue={a.reason} required maxLength={360} />
              </label>
              <label>
                Ошибка
                <input name="error" defaultValue={a.error} maxLength={180} />
              </label>
              <button className="primary">Сохранить исправление</button>
            </form>
          ) : (
            <div className="stack">
              <div>
                <small>
                  {a.date} · {a.edited ? 'Исправлено тобой' : 'Оценка ИИ'}
                </small>
                <h3>
                  {a.skill} · {results[a.result]}
                </h3>
                <p>{a.reason}</p>
              </div>
              {a.error && (
                <div>
                  <b>{a.fixed ? 'Исправлено' : 'Ошибка'}</b>
                  <p>{a.error}</p>
                  <button className="link" onClick={() => patch(a, { fixed: !a.fixed })}>
                    {a.fixed ? 'Вернуть в работу' : 'Отметить исправленной'}
                  </button>
                </div>
              )}
              <Evidence chat={c} db={db} item={a} />
              <details>
                <summary>Повторить без подсказок</summary>
                {(Object.keys(exercises) as Kind[]).map((k) => (
                  <button
                    key={k}
                    className="link"
                    disabled={blocked}
                    onClick={() => repeat({ task: a.task, skill: a.skill, key: attemptKey(a), kind: k })}
                  >
                    {exercises[k][0]}
                  </button>
                ))}
              </details>
              <div className="row">
                <button className="primary" onClick={() => open(c.id)}>
                  К занятию
                </button>
                <button className="outline" onClick={() => editing(true)}>
                  Исправить
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm('Убрать эту попытку из памяти предмета? Чат сохранится.'))
                      modify((v) => forget(v, a))
                  }}
                >
                  Забыть
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </section>
  )
}
function Evidence({ db, chat, item }: { db: State; chat: Chat; item: Attempt }) {
  const seconds = attemptTime(db, chat, item),
    question = chat.messages[item.turn - 2],
    reply = chat.messages[item.turn - 1]
  return (
    <div>
      <small>
        {seconds === undefined ? 'Нет замера' : `По таймеру перед ответом · ${clockText(seconds)} мин:сек`}
      </small>
      {question?.role === 'assistant' && (
        <details>
          <summary>Задание или подсказка</summary>
          <Rich text={question.content} />
        </details>
      )}
      <details open>
        <summary>Мой ответ №{item.turn}</summary>
        <Rich text={reply.content} />
      </details>
      {chat.messages[item.turn]?.role === 'assistant' && (
        <details>
          <summary>Обратная связь</summary>
          <Rich text={chat.messages[item.turn].content} />
        </details>
      )}
    </div>
  )
}
