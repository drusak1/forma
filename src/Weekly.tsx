import { canInsert, insertPractice, practiceTitle, reviews } from './coaching.ts'
import { period } from './metrics.ts'
import { results } from './learning.ts'
import { useEffect, useRef, useState } from 'react'
import { CalendarRange } from 'lucide-react'
import { dateText, duration, local, monday, shift, type State } from './domain.ts'
import { action, read, save } from './platform.ts'
import { dueWeek, weeklyData, saveDigest } from './weekly.ts'
import { Rich } from './ui.tsx'

const range = (week: string) => `${dateText(week)} — ${dateText(shift(week, 6))}`
export function useWeekly(
  db: State,
  now: number,
  model: string,
  idle: boolean,
  busy: (v: string) => void,
  apply: (fn: (d: State) => State) => boolean,
  settings: () => void,
  open: (id: string) => void,
) {
  const [auto, toggle] = useState(() => read<boolean>('weeklyAuto') === true),
    [error, fail] = useState(''),
    [pending, setPending] = useState(''),
    [chosen, select] = useState('')
  const due = dueWeek(now),
    current = monday(local(now)),
    list = db.digests || [],
    latest = list[0],
    selected = list.find((d) => d.week === chosen) || latest
  const suggested =
    selected && !db.coachOff && selected.week >= shift(current, -7)
      ? db.subjects
          .filter((s) => !s.archived && !s.change)
          .flatMap((s) =>
            reviews(db, s, local(now), 30).filter(
              (r) =>
                r.rows[0].date >= selected.week &&
                r.rows[0].date <= shift(selected.week, 6) &&
                r.rows[0].result < 3 &&
                canInsert(s, r),
            ),
          )
          .sort((a, b) => a.day.localeCompare(b.day))[0]
      : undefined
  const running = useRef(false),
    attempted = useRef('')
  async function generate(week: string, scheduled = false) {
    if (running.current) return
    const data = weeklyData(db, week)
    if (!data) {
      if (!scheduled) fail(`За период ${range(week)} пока нет учебных записей.`)
      return
    }
    if (!model) {
      if (!scheduled) settings()
      return
    }
    running.current = true
    busy('weekly')
    setPending(week)
    fail('')
    try {
      const r = await action('ask', { model, purpose: 'weekly', messages: data.messages })
      const text = r.answer?.trim()
      if (!text) return fail(`${range(week)}: ${r.error || 'Нет ответа. Можно повторить обзор.'}`)
      const result = {
        week,
        at: Date.now(),
        ms: data.ms,
        lessons: data.lessons,
        text: text.slice(0, 8000),
        final: week <= due,
      }
      if (apply((d) => saveDigest(d, result))) select(week)
    } finally {
      running.current = false
      setPending('')
      busy('')
    }
  }
  useEffect(() => {
    if (
      !auto ||
      !model ||
      !idle ||
      db.timer ||
      attempted.current === due ||
      list.some((d) => d.week === due && d.final)
    )
      return
    attempted.current = due
    void generate(due, true)
  }, [auto, model, idle, due, db.timer])
  return (
    <section className="card weekly" aria-label="Итоги недели">
      <header>
        <div className="row">
          <CalendarRange />
          <h2>Итоги недели</h2>
        </div>
        {list.length > 1 ? (
          <select aria-label="Неделя обзора" value={selected.week} onChange={(e) => select(e.target.value)}>
            {list.map((d) => (
              <option key={d.week} value={d.week}>
                {range(d.week)}
              </option>
            ))}
          </select>
        ) : (
          selected && <small>{range(selected.week)}</small>
        )}
      </header>
      {selected && (
        <>
          <small>
            {duration(selected.ms)} · занятий в чате: {selected.lessons} ·{' '}
            {selected.final ? 'Обзор' : 'Предварительно'} на {new Date(selected.at).toLocaleString('ru-RU')}
          </small>
          <Rich text={selected.text} />
          <details>
            <summary>Сравнение и попытки за неделю</summary>
            {suggested && (
              <div className="weekly-change">
                <b>Предложение по попыткам · {practiceTitle(suggested)}</b>
                <p>
                  {suggested.reason} Добавить перед следующей темой · {suggested.minutes} мин. Рекомендованная
                  дата: {dateText(suggested.day)}.
                </p>
                <button
                  className="outline"
                  disabled={!idle}
                  onClick={() =>
                    apply((d) => ({
                      ...d,
                      subjects: d.subjects.map((s) =>
                        s.id === suggested.subject ? insertPractice(s, suggested, Date.now()) : s,
                      ),
                    }))
                  }
                >
                  Подтвердить добавление в план
                </button>
                <button className="link" onClick={() => open(suggested.rows[0].chat)}>
                  Показать основание
                </button>
                <button
                  className="link"
                  onClick={() =>
                    apply((d) => ({
                      ...d,
                      subjects: d.subjects.map((s) =>
                        s.id === suggested.subject
                          ? { ...s, dismissed: [suggested.key, ...(s.dismissed || [])].slice(0, 200) }
                          : s,
                      ),
                    }))
                  }
                >
                  Не предлагать
                </button>
              </div>
            )}
            {db.subjects
              .filter((s) => !s.archived)
              .map((s) => {
                const current = period(db, s, selected.week, shift(selected.week, 6)),
                  prior = period(db, s, shift(selected.week, -7), shift(selected.week, -1))
                return (
                  <div key={s.id}>
                    <b>{s.name}</b>
                    <small>
                      {duration(current.ms)} / ранее {duration(prior.ms)} · применение без помощи{' '}
                      {current.total ? `${current.independent} из ${current.total}` : '—'} / ранее{' '}
                      {prior.total ? `${prior.independent} из ${prior.total}` : '—'}
                    </small>
                    {current.rows.map((a) => (
                      <button key={a.id} onClick={() => open(a.chat)}>
                        {a.task} · {results[a.result]}
                      </button>
                    ))}
                  </div>
                )
              })}
          </details>
        </>
      )}
      {pending && <p role="status">Собираю обзор · {range(pending)}…</p>}
      {error && <small role="alert">{error}</small>}
      <div className="row">
        <label className="row">
          <input
            type="checkbox"
            checked={auto}
            disabled={!!pending}
            onChange={(e) => {
              save('weeklyAuto', e.target.checked)
              toggle(e.target.checked)
            }}
          />
          По воскресеньям в 20:00
        </label>
        <div className="flex" />
        {pending ? (
          <button className="link" onClick={() => action('cancel')}>
            Остановить
          </button>
        ) : (
          <>
            {due !== current && (
              <button className="link" disabled={!idle} onClick={() => generate(due)}>
                Прошлая неделя
              </button>
            )}
            <button className="outline" disabled={!idle} onClick={() => generate(current)}>
              {list.some((d) => d.week === current) ? 'Обновить за эту неделю' : 'Обзор за эту неделю'}
            </button>
          </>
        )}
      </div>
      {!idle && !pending && db.timer && <small>Поставь таймер на паузу для обзора.</small>}
      <small>
        ChatGPT получит выдержки из занятий и заметок Forma, оценки, повторы и время по активным предметам.
        Без чтения других папок. Если Forma закрыта — при следующем запуске.{' '}
        {auto && !model && (
          <button className="link" onClick={settings}>
            Подключить ChatGPT
          </button>
        )}
      </small>
    </section>
  )
}
