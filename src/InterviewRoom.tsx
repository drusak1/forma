import { DraftBuffer } from './DraftBuffer.tsx'
import { useState } from 'react'
import { ArrowUpRight, MessagesSquare, Timer, CheckCircle2 } from 'lucide-react'
import { cases, tracks, type Track } from './interviewCases.ts'
import {
  advance,
  answers,
  begin,
  newSession,
  probeRequest,
  reveal,
  reviewRequest,
  roundNumber,
  scenarioFor,
  selectQuestion,
  verifiedReport,
  type Session,
} from './interview.ts'
import { Modal } from './ui.tsx'
import { action } from './platform.ts'
import { clockText, timeReport } from './timing.ts'
import { start, type Chat, type Entry, type State, type Subject } from './domain.ts'
import './interview.css'

type Apply = (fn: (d: State) => State) => boolean
type Shared = {
  db: State
  subject: Subject
  apply: Apply
  open: (id: string) => void
  model: string
  blocked: boolean
}
function pickCase(subject: string) {
  if (/polsk|польск/i.test(subject)) return 'polish1'
  if (/english|англ/i.test(subject)) return 'english1'
  if (/system|дизайн|сисдиз|архитектур/i.test(subject)) return 'short1'
  if (/\bml\b|машинн|математ/i.test(subject)) return 'churn1'
  return 'pair1'
}
function create(props: Shared, key: string, minutes: number, guided: boolean, adaptive: boolean) {
  if (props.blocked || props.db.timer || props.subject.archived) return
  const at = Date.now(),
    session = newSession(props.subject.id, key, minutes, guided, adaptive, at)
  if (props.apply((d) => begin(d, session, at))) props.open(session.id)
}
export function InterviewCard(props: Shared) {
  const { subject: s, db, open, model, blocked } = props
  const [visible, show] = useState(false),
    [key, choose] = useState(() => pickCase(s.name)),
    [guided, train] = useState(false),
    [adaptive, adapt] = useState(false)
  const test = cases[key],
    [minutes, set] = useState(test.minutes)
  const recent = db.chats.filter((c) => c.subject === s.id && !c.archived && c.interview)
  const pending = recent.find((c) => c.outcome === undefined),
    last = recent.find((c) => c.outcome !== undefined)
  function select(id: string) {
    choose(id)
    set(cases[id].minutes)
  }
  return (
    <section className="card mock-card">
      <header>
        <div className="row">
          <MessagesSquare />
          <h2>Интервью и практика</h2>
        </div>
        <button className="outline" onClick={() => show(true)}>
          Новое интервью
        </button>
      </header>
      <small>Три вопроса по одному · тренировка с подсказками или самостоятельная попытка.</small>
      {pending && (
        <button className="link" onClick={() => open(pending.id)}>
          Продолжить · {pending.title}
        </button>
      )}
      {last && (
        <button className="link" onClick={() => open(last.id)}>
          Последний разбор · {last.title}
        </button>
      )}
      {visible && (
        <Modal title="Новая попытка" close={() => show(false)}>
          <div className="stack mock-setup">
            <label>
              Направление
              <select
                value={test.track}
                onChange={(e) => select(Object.keys(cases).find((id) => cases[id].track === e.target.value)!)}
              >
                {(Object.keys(tracks) as Track[]).map((k) => (
                  <option key={k} value={k}>
                    {tracks[k]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Сценарий
              <select value={key} onChange={(e) => select(e.target.value)}>
                {Object.entries(cases)
                  .filter(([, v]) => v.track === test.track)
                  .map(([id, v]) => (
                    <option value={id} key={id}>
                      {v.name} · {v.language}
                    </option>
                  ))}
              </select>
            </label>
            <div className="row">
              <label className="flex">
                Условия попытки
                <select
                  value={guided ? 'training' : 'strict'}
                  onChange={(e) => train(e.target.value === 'training')}
                >
                  <option value="strict">Интервью · без подсказок</option>
                  <option value="training">Тренировка · с подсказками</option>
                </select>
              </label>
              <label>
                Минут
                <input
                  type="number"
                  min="5"
                  max="120"
                  value={minutes || ''}
                  onChange={(e) => set(+e.target.value)}
                />
              </label>
            </div>
            <small>
              Время — ориентир. Попытка не завершится сама. Ответы сохраняются в истории предмета. Никакого
              автоматического зачёта темы.
            </small>
            {model ? (
              <>
                <label className="row">
                  <input type="checkbox" checked={adaptive} onChange={(e) => adapt(e.target.checked)} />
                  ИИ выбирает уточнения
                </label>
                <small>
                  При выборе между вопросами модель получит текущий ответ и условие. Без этой опции всё до
                  разбора работает локально.
                </small>
              </>
            ) : (
              <small>
                Офлайн: вопросы по сценарию, затем самопроверка. Для разбора ИИ нужен подключённый профиль.
              </small>
            )}
            {db.timer && <small>Сначала поставь активное занятие на паузу.</small>}
            <button
              className="primary"
              disabled={blocked || !!db.timer || !Number.isInteger(minutes) || minutes < 5 || minutes > 120}
              onClick={() => create(props, key, minutes, guided, !!model && adaptive)}
            >
              Начать попытку
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}

type Props = Shared & {
  chat: Chat
  entries: Entry[]
  busy: (v: string) => void
  loading: string
  settings: () => void
  demo: boolean
  back: () => void
  fail: (msg: string) => void
}
export function InterviewRoom(props: Props) {
  const { chat, db, subject, model, loading, blocked, busy, apply, entries, fail } = props
  const [confirm, show] = useState(false),
    [notice, info] = useState('')
  const m = chat.interview,
    test = m && scenarioFor(m.scenario)
  if (!m || !test)
    return (
      <section className="card">
        <p>Сценарий недоступен. Ответы сохранены в истории.</p>
        {chat.messages.map((x, i) => (
          <pre key={i}>{x.content}</pre>
        ))}
      </section>
    )
  const c = chat as Session,
    index = roundNumber(c),
    round = test.rounds[index],
    closed = c.outcome !== undefined
  const active = db.timer?.chat === c.id,
    seconds = timeReport(c, entries).lessonSeconds,
    limit = (c.budget || test.minutes) * 60
  const rows = answers(c, entries),
    results = m.report,
    answered = rows.filter((r) => !r.skipped).length
  const job = 'interview:' + c.id,
    locked = blocked || !!subject.archived || !!c.archived
  function patch(fields: Partial<Chat>) {
    return apply((d) => ({ ...d, chats: d.chats.map((x) => (x.id === c.id ? { ...x, ...fields } : x)) }))
  }
  async function submit(op: 'submit' | 'skip' | 'finish') {
    if (locked || !active || closed) return
    show(false)
    fail('')
    info('')
    const submittedAt = Date.now()
    const messages = op === 'submit' && probeRequest(c)
    let choice = 0
    if (messages && model) {
      busy(job)
      try {
        const r = await action('ask', { model, messages })
        const count = test!.rounds[index + 1].questions.length
        choice = selectQuestion(r.answer, count)
        if (!r.answer || String(choice + 1) !== r.answer.trim())
          info('Уточнение недоступно. Продолжаем локально.')
      } finally {
        busy('')
      }
    } else if (messages) info('ИИ не подключён. Продолжаем локально.')
    const nextAt = messages && model ? Date.now() : submittedAt
    apply((d) => advance(d, c, submittedAt, op, choice, nextAt))
  }
  async function review() {
    if (!model || locked || !closed || m?.report) return
    const messages = reviewRequest(c, entries)
    if (!messages) return
    busy(job)
    fail('')
    try {
      const reply = await action('ask', { model, purpose: 'wrapup', messages })
      const report = verifiedReport(c, reply.answer || '')
      if (!report)
        return fail(
          reply.error || 'Не удалось сверить разбор с ответами. Попытка сохранена, можно повторить запрос.',
        )
      apply((d) => ({
        ...d,
        chats: d.chats.map((x) =>
          x.id === c.id && x.messages === c.messages && x.interview && x.outcome !== undefined
            ? { ...x, interview: { ...x.interview, report } }
            : x,
        ),
      }))
    } finally {
      busy('')
    }
  }
  const transcript = rows.map((row) => {
    const i = row.number - 1,
      feedback = results?.feedback.find((r) => r.number === row.number)
    return (
      <details key={row.number} className="mock-review" open={closed}>
        <summary>
          {row.number}. {test.rounds[i].label} ·{' '}
          {row.skipped ? 'Пропущено' : row.seconds === undefined ? 'Без замера' : clockText(row.seconds)}
          {row.hint ? ' · С подсказкой' : ''}
        </summary>
        <p>{row.question}</p>
        {!row.skipped && <pre>{row.answer}</pre>}
        {closed && (
          <div className="mock-criterion">
            <b>Самопроверка</b>
            <p>{test.rounds[i].criterion}</p>
          </div>
        )}
        {feedback && (
          <>
            <blockquote>{feedback.quote}</blockquote>
            <b>Что получилось</b>
            <p>{feedback.strength}</p>
            <b>Что улучшить</b>
            <p>{feedback.improve}</p>
          </>
        )}
      </details>
    )
  })
  return (
    <section className="mock-room stack">
      <header>
        <div>
          <small>
            {tracks[test.track]} · {test.language} · {m.guided ? 'С подсказками' : 'Без подсказок'}
          </small>
          <h1>{test.name}</h1>
        </div>
        <div className="mock-clock">
          <Timer />
          {clockText(seconds)} / {c.budget} мин
        </div>
      </header>
      <div className="mock-steps">
        {test.rounds.map((_, i) => (
          <span
            key={i}
            data-current={i === index && !closed}
            data-done={i < index}
            data-skip={m.skipped.includes(i)}
          />
        ))}
      </div>
      <div className="card mock-question">
        <b>Условие</b>
        <p>{test.context}</p>
        <details>
          <summary>Уточнить условия</summary>
          <p>{test.facts}</p>
        </details>
      </div>
      {!closed && round ? (
        <>
          <section className="card mock-question" key={index}>
            <small>
              Вопрос {index + 1} из {test.rounds.length} · {active ? 'Время идёт' : 'Пауза'}
            </small>
            <h2>{c.messages.at(-1)?.content}</h2>
            {seconds >= limit && (
              <small className="mock-warning">Плановое время вышло. Можно закончить или продолжить.</small>
            )}
            {m.guided &&
              (m.hints.includes(index) ? (
                <p className="mock-criterion">{round.hint}</p>
              ) : (
                <button
                  className="link"
                  disabled={locked || !active}
                  onClick={() => patch({ interview: reveal(c).interview })}
                >
                  Открыть подсказку
                </button>
              ))}
            <DraftBuffer key={`${c.id}:${index}`} value={c.draft} save={(draft) => patch({ draft })}>
              {(input) => (
                <>
                  <textarea
                    className={test.track === 'coding' ? 'mock-code' : ''}
                    aria-label="Ответ кандидата"
                    disabled={locked || !active}
                    maxLength={12000}
                    spellCheck={false}
                    placeholder={
                      test.track === 'coding'
                        ? 'Объясни идею или вставь код. Код не исполняется.'
                        : 'Твой ответ…'
                    }
                    {...input}
                  />
                  <small>
                    Черновик сохраняется · {input.value.length} / 12 000
                    {m.adaptive ? ' · Выбор уточнений с ИИ' : ''}
                  </small>
                  {notice && <small role="status">{notice}</small>}
                  {loading === job ? (
                    <div className="row">
                      <p role="status">Выбираю уточнение…</p>
                      <button className="link" onClick={() => void action('cancel')}>
                        Продолжить локально
                      </button>
                    </div>
                  ) : active ? (
                    <footer>
                      <button className="link" disabled={locked} onClick={() => show(true)}>
                        Завершить досрочно
                      </button>
                      <div className="flex" />
                      {!input.value.trim() && (
                        <button className="outline" disabled={locked} onClick={() => void submit('skip')}>
                          Пропустить
                        </button>
                      )}
                      <button
                        className="primary"
                        disabled={locked || !input.value.trim()}
                        onClick={() => void submit('submit')}
                      >
                        {index + 1 === test.rounds.length ? 'Ответить и завершить' : 'Ответить'}
                      </button>
                    </footer>
                  ) : (
                    <button
                      className="primary"
                      disabled={locked || !!db.timer}
                      onClick={() => apply((d) => start(d, c.id, Date.now()))}
                    >
                      {db.timer ? 'Поставь другое занятие на паузу' : 'Продолжить попытку'}
                    </button>
                  )}
                </>
              )}
            </DraftBuffer>
          </section>
          {confirm && (
            <Modal title="Завершить попытку?" close={() => show(false)}>
              <p>
                {c.draft.trim()
                  ? 'Текущий черновик будет записан как ответ.'
                  : 'Текущий вопрос будет отмечен как пропущенный.'}{' '}
                Вернуться к ответам для редактирования будет нельзя.
              </p>
              <button className="primary" disabled={locked || !active} onClick={() => void submit('finish')}>
                Завершить и открыть разбор
              </button>
            </Modal>
          )}
        </>
      ) : (
        <section className="card mock-question">
          <h2>
            <CheckCircle2 /> Разбор попытки
          </h2>
          <p>{c.summary}</p>
          {results ? (
            <>
              <h3>Оценка ИИ</h3>
              <p>{results.summary}</p>
              <b>Что повторить</b>
              <ul>
                {results.next.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
              <small>Цитаты проверены по тексту ответов. Выводы модели могут быть неточными.</small>
            </>
          ) : (
            <>
              <small>
                Ниже — критерии для самопроверки, не оценка правильности. Тема в учебном плане не изменена.
              </small>
              {answered > 0 &&
                !props.demo &&
                (model ? (
                  <>
                    <small>
                      В OpenAI уйдут условие, вопросы, ответы, критерии, время и отметки подсказок. Без
                      заметок и других чатов.
                    </small>
                    <button className="primary" disabled={locked} onClick={() => void review()}>
                      {loading === job ? 'Разбираю ответы…' : 'Получить разбор ИИ'}
                    </button>
                  </>
                ) : (
                  <button className="link" onClick={props.settings}>
                    Подключить ИИ для разбора
                  </button>
                ))}
            </>
          )}
          <div className="row">
            <button
              className="outline"
              disabled={locked || !!db.timer}
              onClick={() =>
                create(props, m.scenario, c.budget || test.minutes, false, !!model && m.adaptive)
              }
            >
              Повторить без подсказок
            </button>
            <button className="link" onClick={props.back}>
              К предмету
            </button>
          </div>
        </section>
      )}
      {transcript}
      {closed && test.links && (
        <div className="card mock-question">
          <b>Практика по ссылкам</b>
          {test.links.map(([name, url]) => (
            <button key={url} className="link" onClick={() => action('link', url)}>
              {name}
              <ArrowUpRight />
            </button>
          ))}
          <small>Откроется браузер. Forma не получает результаты с внешних сайтов.</small>
        </div>
      )}
    </section>
  )
}
