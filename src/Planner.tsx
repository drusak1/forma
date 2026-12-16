import { useMemo, useState } from 'react'
import { CalendarRange, ChevronRight, RotateCcw } from 'lucide-react'
import { dateText, duration, minute, monday, shift, type Entry, type State } from './domain.ts'
import { Modal } from './ui.tsx'
import {
  agenda,
  goalsFor,
  recentWeek,
  sessionMinutes,
  limitsFor,
  loadMs,
  remainingMs,
  remaining,
  saveWeek,
  shortages,
  suggestWeek,
  weekdays,
  weekFacts,
  weekFor,
  type Schedule,
  type Slot,
} from './schedule.ts'
import './planner.css'
const label = (week: string) => `${dateText(week)} — ${dateText(shift(week, 6))}`
type Props = { db: State; today: string; entries: Entry[] }
export function ScheduleCard({
  db,
  today,
  entries,
  edit,
  calendar,
  start,
  blocked,
  budget,
}: Props & {
  edit: (week: string) => void
  calendar: () => void
  start: (id: string, n: number) => void
  blocked: boolean
  budget: number
}) {
  const week = monday(today),
    next = shift(week, 7),
    saved = weekFor(db, week),
    rows = agenda(db, today, entries)
  const facts = weekFacts(db, week, entries)
  const missed = saved?.slots.some(
    (t) => facts.activity.has(t.subject) && facts.dates[t.day] < today && remaining(t, facts) > 0,
  )
  const deficit = saved && shortages(goalsFor(db, week), saved, facts, today).reduce((n, g) => n + g.days, 0)
  return (
    <section className="card schedule-card" aria-label="Расписание недели">
      <header>
        <div className="row">
          <CalendarRange />
          <h2>План недели</h2>
          <small>{label(week)}</small>
        </div>
        <button className="outline" onClick={() => edit(week)}>
          {saved ? 'Изменить неделю' : 'Составить неделю'}
        </button>
      </header>
      {!saved ? (
        <p>Задай дни и минуты по предметам. Посмотри расписание до сохранения.</p>
      ) : (
        <>
          <div className="schedule-strip">
            {facts.dates.map((date, i) => {
              const slots = saved.slots.filter((t) => t.day === i && facts.activity.has(t.subject)),
                done = slots.filter((t) => !remaining(t, facts)).length
              return (
                <div key={date} data-today={today === date}>
                  <small>
                    {weekdays[i]} · {date.slice(-2)}
                  </small>
                  <b>{slots.length ? `${done}/${slots.length}` : '—'}</b>
                </div>
              )
            })}
          </div>
          {!rows.length && <p>Сегодня по плану свободно.</p>}
          {rows.map(({ course, review, left, slot }) => (
            <div key={course.id} className="row schedule-row">
              <div className="flex">
                <b>{course.name}</b>
                <small>
                  {left
                    ? review
                      ? `Повтор · ${review.title}`
                      : `Осталось ${left} из ${slot.minutes} мин`
                    : 'Время на сегодня набрано'}
                </small>
              </div>
              {!!left && (
                <button className="link" disabled={blocked} onClick={() => start(course.id, left)}>
                  Заниматься · {sessionMinutes(left, budget)} мин <ChevronRight />
                </button>
              )}
            </div>
          ))}
          {!!deficit && (
            <small className="schedule-warning">
              {missed ? 'Есть пропуски. ' : ''}Не распределено дней по предметам: {deficit}. В «Изменить
              неделю» можно пересобрать оставшиеся дни.
            </small>
          )}
        </>
      )}
      <footer>
        <button className="link" onClick={() => edit(next)}>
          {weekFor(db, next) ? 'Изменить следующую неделю' : 'Запланировать следующую неделю'}
        </button>
        {saved && (
          <button className="link" onClick={calendar}>
            В календарь
          </button>
        )}
      </footer>
    </section>
  )
}
export function Planner({
  db,
  today,
  entries,
  week,
  apply,
  close,
}: Props & { week: string; apply: (f: (d: State) => State) => boolean; close: () => void }) {
  const courses = db.subjects.filter((s) => !s.archived)
  const facts = useMemo(() => weekFacts(db, week, entries), [db, week, entries])
  const prior = weekFor(db, week)
  const [goals, setGoals] = useState(() => goalsFor(db, week)),
    [limits, setLimits] = useState(() => limitsFor(db, week))
  const [manual, setManual] = useState<Schedule | undefined>(prior)
  const suggestion = useMemo(
    () => suggestWeek(week, today, goals, limits, facts),
    [week, today, goals, limits, facts],
  )
  // Keep past and completed slots for the calendar, never reallocate them.
  const locked = (t: Slot) => facts.dates[t.day] < today || !remaining(t, facts)
  const schedule = manual ?? {
    ...suggestion,
    slots: [
      ...(prior?.slots.filter(
        (t) => locked(t) && !suggestion.slots.some((x) => x.subject === t.subject && x.day === t.day),
      ) || []),
      ...suggestion.slots,
    ],
  }
  const names = new Map(courses.map((s) => [s.id, s.name]))
  const need = shortages(goals, schedule, facts, today),
    used = loadMs(schedule, facts, today)
  const digest = db.digests?.find((d) => d.week === shift(week, -7))
  const valid =
    limits.every((n) => Number.isInteger(n) && n >= 0 && n <= 1440) &&
    goals.every((g) => !g.days || (Number.isInteger(g.minutes) && g.minutes >= 1 && g.minutes <= 1440))
  const canMove = (t: Slot, day: number) =>
    day === t.day ||
    (facts.dates[day] >= today &&
      !schedule.slots.some((x) => x.subject === t.subject && x.day === day) &&
      remaining({ ...t, day }, facts) > 0 &&
      used[day] + remainingMs({ ...t, day }, facts) <= limits[day] * minute)
  function move(t: Slot, day: number) {
    if (day >= 0 && !canMove(t, day)) return
    setManual({
      ...schedule,
      slots: schedule.slots
        .flatMap((x) => (x !== t ? [x] : day < 0 ? [] : [{ ...x, day }]))
        .sort((a, b) => a.day - b.day),
    })
  }
  const stale = week < monday(today)
  return (
    <Modal title="План недели" close={close}>
      <div className="planner">
        <div className="row">
          <b>{label(week)}</b>
          <small>Понедельник — воскресенье</small>
        </div>
        <p>
          Цели действуют с этой недели до следующего изменения. Расписание сохраняется только на выбранную
          неделю. Ноль дней — без цели.
        </p>
        <div className="planner-goals">
          <small>Предмет</small>
          <small>Дней</small>
          <small>Минут в день</small>
          <small>Пред. неделя</small>
          {goals.map((g, i) => {
            const update = (patch: Partial<typeof g>) => {
              setGoals(goals.map((x) => (x === g ? { ...x, ...patch } : x)))
              setManual(undefined)
            }
            const previous = recentWeek(courses[i], week, today, entries, !!digest?.final)
            return (
              <div className="planner-goal" key={g.subject}>
                <b>{courses[i].name}</b>
                <select
                  aria-label={'Дней · ' + courses[i].name}
                  value={g.days}
                  onChange={(e) => update({ days: +e.target.value })}
                >
                  {Array.from({ length: 8 }, (_, j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={'Минут · ' + courses[i].name}
                  type="number"
                  min="1"
                  max="1440"
                  disabled={!g.days}
                  value={g.minutes || ''}
                  onChange={(e) => update({ minutes: +e.target.value })}
                />
                <small>
                  {previous.days ? previous.count + ' / ' + previous.days + ' дн.' : 'Без цели'}
                  {g.days > 0 && previous.suggest && previous.suggest < g.minutes && (
                    <button
                      className="link"
                      title="По медиане учебных дней прошлой недели, округлено вниз до 5 минут"
                      onClick={() => update({ minutes: previous.suggest! })}
                    >
                      Попробовать {previous.suggest} мин
                    </button>
                  )}
                </small>
              </div>
            )
          })}
        </div>
        {digest && (
          <details>
            <summary>Итоги предыдущей недели</summary>
            <p>{digest.text}</p>
          </details>
        )}
        <b>Доступно минут в день · 0 — выходной</b>
        <div className="planner-limits">
          {weekdays.map((name, i) => (
            <label key={name}>
              {name} · {facts.dates[i].slice(-2)}
              <input
                aria-label={'Лимит · ' + name}
                type="number"
                min="0"
                max="1440"
                disabled={facts.dates[i] < today}
                value={limits[i]}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  setLimits(limits.map((n, j) => (j === i ? +e.target.value : n)))
                  setManual(undefined)
                }}
              />
            </label>
          ))}
        </div>
        <small>
          Учитываем время всех занятий и открытые повторы. Изменение целей или лимитов заново распределит
          оставшиеся дни, включая ручные переносы. Даты повторений и темы не меняются.
        </small>
        <header>
          <b>
            Предпросмотр ·{' '}
            {duration(
              schedule.slots
                .filter((t) => !locked(t) && names.has(t.subject))
                .reduce((n, t) => n + remainingMs(t, facts), 0),
            )}{' '}
            осталось
          </b>
          <button className="link" onClick={() => setManual(undefined)}>
            <RotateCcw />
            Пересобрать остаток
          </button>
        </header>
        {facts.dates.map((date, i) => {
          const slots = schedule.slots.filter((t) => t.day === i && names.has(t.subject))
          return (
            <div className="planner-day" data-today={today === date} key={date}>
              <div>
                <b>
                  {weekdays[i]} · {date.slice(-2)}
                </b>
                <small>
                  {Math.ceil(used[i] / minute)} / {limits[i]} мин
                </small>
              </div>
              <div className="flex">
                {!slots.length && (
                  <small>{date < today ? 'Прошло' : limits[i] ? 'Свободно' : 'Выходной'}</small>
                )}
                {slots.map((t) => {
                  const left = remaining(t, facts),
                    name = names.get(t.subject),
                    due = facts.reviews.find((d) => d.subject === t.subject && d.date <= date)
                  return (
                    <div key={t.subject} className="row">
                      <div className="flex">
                        {name} · {!left ? 'Время набрано' : date < today ? 'Пропущено' : `${left} мин`}
                        {due &&
                          left > 0 &&
                          date >= today &&
                          !schedule.slots.some(
                            (x) =>
                              x.subject === t.subject &&
                              x.day < t.day &&
                              !locked(x) &&
                              facts.dates[x.day] >= due.date,
                          ) && <small>Повтор · {due.title}</small>}
                      </div>
                      {!locked(t) && (
                        <select
                          aria-label={`Перенести · ${name} · ${weekdays[i]}`}
                          value={i}
                          onChange={(e) => move(t, +e.target.value)}
                        >
                          {weekdays.map((n, j) => (
                            <option key={n} value={j} disabled={!canMove(t, j)}>
                              {n}
                            </option>
                          ))}
                          <option value={-1}>Убрать</option>
                        </select>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
        {!valid && <p role="alert">Укажи целые минуты до 1440. Для занятия нужна хотя бы минута.</p>}
        {need.length > 0 && (
          <div className="schedule-warning">
            Не распределено: {need.map((g) => `${names.get(g.subject)} — ${g.days} дн.`).join('; ')}. Можно
            изменить лимиты или сохранить неполную неделю.
          </div>
        )}
        {stale && <p role="alert">Неделя закончилась. Открой план заново.</p>}
        <footer>
          {prior && (
            <button
              className="link"
              onClick={() => {
                if (
                  confirm(
                    'Убрать расписание этой недели? Недельные цели, занятия, повторы и время сохранятся.',
                  ) &&
                  apply((d) => ({ ...d, schedules: d.schedules?.filter((w) => w.week !== week) }))
                )
                  close()
              }}
            >
              Убрать расписание
            </button>
          )}
          <button className="outline" onClick={close}>
            Отмена
          </button>
          <button
            className="primary"
            disabled={stale || !valid || !!db.timer}
            onClick={() => {
              if (apply((d) => saveWeek(d, schedule, goals))) close()
            }}
          >
            Сохранить неделю
          </button>
        </footer>
        {db.timer && <small>Для сохранения плана поставь таймер на паузу.</small>}
      </div>
    </Modal>
  )
}
