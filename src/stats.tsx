import type { Schedule } from './schedule.ts'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, PencilLine, ArrowUpRight } from 'lucide-react'
import {
  dateText,
  duration,
  minute,
  monday,
  shift,
  split,
  totals,
  weekStats,
  type Entry,
  type Subject,
} from './domain.ts'
import { tint, Badge } from './ui.tsx'
const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
export function Bars({
  entries,
  today,
  jump,
}: {
  entries: Entry[]
  today: string
  jump: (day: string) => void
}) {
  const by = totals(entries),
    dates = range(7).map((i) => shift(monday(today), i)),
    values = dates.map((k) => by[k] || 0),
    max = Math.max(...values, 30 * minute)
  return (
    <>
      <strong className="big">{duration(sum(values))}</strong>
      <div className="bars">
        {dates.map((d, i) => (
          <button
            key={d}
            onClick={() => jump(d)}
            title={`${dateText(d)} · ${duration(values[i])}`}
            className={d === today ? 'selected' : ''}
          >
            <span style={{ height: Math.max(3, (values[i] / max) * 85) }} />
            {days[i]}
          </button>
        ))}
      </div>
    </>
  )
}
export function Goals({
  subjects,
  entries,
  day,
  open,
}: {
  subjects: Subject[]
  entries: Entry[]
  day: string
  open: (s: Subject) => void
}) {
  return (
    <div className="goals">
      {subjects.map((s, i) => {
        const a = weekStats(s, day, entries)
        return (
          <button key={s.id} onClick={() => open(s)}>
            <Badge s={s} index={i} />
            <div className="flex">
              <div className="row">
                <b className="clip flex">{s.name}</b>
                <small>{duration(a.ms)}</small>
              </div>
              <div className="segments">
                {range(a.goal.days || 1).map((j) => (
                  <i style={{ background: a.days > j && a.goal.days ? tint(i) : undefined }} key={j} />
                ))}
              </div>
            </div>
            <small className="goalcount">{a.goal.days ? `${a.days} / ${a.goal.days} дн.` : 'Без цели'}</small>
          </button>
        )
      })}
    </div>
  )
}
type Props = {
  schedule?: Schedule
  editWeek: (week: string) => void
  map: boolean
  subjects: Subject[]
  entries: Entry[]
  today: string
  day: string
  setDay: (d: string) => void
  edit: (subject: string, entry?: Entry) => void
  open: (chat: string) => void
  activeId?: string
}
export function Calendar({
  schedule,
  editWeek,
  map,
  subjects,
  entries,
  today,
  day,
  setDay,
  edit,
  open,
  activeId,
}: Props) {
  const [filter, set] = useState(''),
    subject = subjects.find((s) => s.id === filter),
    sums = totals(entries, filter)
  const dates = range(7).map((i) => shift(monday(day), i)),
    first = shift(monday(today), -52 * 7),
    cells = range(371).map((i) => shift(first, i))
  const slots =
    schedule?.slots.filter(
      (t) => (!filter || t.subject === filter) && subjects.some((s) => s.id === t.subject && !s.archived),
    ) || []
  const planned = (i: number) => slots.filter((t) => t.day === i)
  const items = entries.filter((e) => !filter || e.subject === filter).flatMap(split)
  const total = sum((map ? cells : dates).map((d) => sums[d] || 0))
  const info = subject && weekStats(subject, day, entries)
  return (
    <div className="stack">
      <header>
        <h1>{map ? 'Активность' : 'Календарь'}</h1>
        <select aria-label="Фильтр по предмету" value={filter} onChange={(e) => set(e.target.value)}>
          <option value="">Все предметы</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </header>
      <section className="card stack">
        <header>
          <div>
            <h2>
              {duration(total)} {map ? 'за год' : 'за неделю'}
            </h2>
            <p>
              {map
                ? `${cells.filter((d) => sums[d]).length} дн. с занятиями`
                : info?.goal.days
                  ? `Цель: ${info.days} / ${info.goal.days} дн. по ${info.goal.minutes} мин · ${Math.floor(total / minute)} / ${info.goal.minutes * info.goal.days} мин`
                  : `${dateText(dates[0])} — ${dateText(dates[6])}`}
            </p>
          </div>
          {!map && (
            <div className="row">
              <button className="icon" aria-label="Предыдущая неделя" onClick={() => setDay(shift(day, -7))}>
                <ChevronLeft />
              </button>
              <button className="outline" onClick={() => setDay(today)}>
                Сегодня
              </button>
              <button className="icon" aria-label="Следующая неделя" onClick={() => setDay(shift(day, 7))}>
                <ChevronRight />
              </button>
            </div>
          )}
        </header>
        {map ? (
          <div className="heat">
            <div className="months">
              {cells
                .filter((_, i) => !(i % 7))
                .map((d, i) => (
                  <span key={d}>
                    {i < 51 && shift(d, 7).slice(5, 7) !== d.slice(5, 7)
                      ? dateText(shift(d, 7), { month: 'short' })
                      : ''}
                  </span>
                ))}
            </div>
            <div className="grid">
              {cells.map((d) => (
                <button
                  key={d}
                  onClick={() => setDay(d)}
                  disabled={d > today}
                  className={d === day ? 'chosen' : ''}
                  data-level={
                    !sums[d]
                      ? 0
                      : sums[d] < 20 * minute
                        ? 1
                        : sums[d] < 40 * minute
                          ? 2
                          : sums[d] < 60 * minute
                            ? 3
                            : 4
                  }
                  title={`${dateText(d, { year: 'numeric', month: 'long', day: 'numeric' })} · ${duration(sums[d] || 0)}`}
                />
              ))}
            </div>
            <footer>
              0 мин
              {range(5).map((j) => (
                <i key={j} data-level={j} />
              ))}
              60+ мин
            </footer>
          </div>
        ) : (
          <div className="week">
            {dates.map((d, i) => (
              <button key={d} className={day === d ? 'chosen' : ''} onClick={() => setDay(d)}>
                <small>{days[i]}</small>
                <b>{d.slice(-2)}</b>
                <div>
                  {subjects.map((s, i) => {
                    const count = items.filter((x) => x.subject === s.id && x.date === d).length
                    return count ? <i title={s.name} key={s.id} style={{ background: tint(i) }} /> : null
                  })}
                </div>
                <small>{sums[d] ? duration(sums[d]) : '—'}</small>
                {planned(i).length > 0 && (
                  <small className="planned">
                    План · {planned(i).reduce((n, t) => n + t.minutes, 0)} мин
                  </small>
                )}
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="card">
        <header>
          <h2>
            {dateText(day, { weekday: 'short', day: 'numeric', month: 'long' })} · {duration(sums[day] || 0)}
          </h2>
          {day <= today && (
            <button className="link" onClick={() => edit(filter)}>
              <Plus />
              Добавить занятие
            </button>
          )}
        </header>
        {!map && (
          <div className="calendar-agenda">
            {planned(dates.indexOf(day)).map((t) => {
              const ms = items
                .filter((x) => x.date === day && x.subject === t.subject)
                .reduce((n, x) => n + x.ms, 0)
              return (
                <small key={t.subject}>
                  По плану · {subjects.find((s) => s.id === t.subject)?.name} · {Math.floor(ms / minute)} /{' '}
                  {t.minutes} мин
                  {ms >= t.minutes * minute ? ' · Время набрано' : day < today ? ' · Пропущено' : ''}
                </small>
              )
            })}
            {dates[0] >= monday(today) &&
              dates[0] <= shift(monday(today), 7) &&
              subjects.some((s) => !s.archived) && (
                <button className="link" onClick={() => editWeek(dates[0])}>
                  {schedule ? 'Изменить неделю' : 'Составить неделю'}
                </button>
              )}
          </div>
        )}
        {items
          .filter((x) => x.date === day)
          .map((x) => {
            const s = subjects.find((s) => s.id === x.subject)!
            return (
              <div key={x.id} className="listitem">
                <Badge s={s} index={subjects.indexOf(s)} />
                <div className="flex clip">
                  <b>{s.name}</b>
                  <p className="clip">
                    {x.start ? new Date(x.start).toTimeString().slice(0, 5) + ' · ' : ''}
                    {x.type} · {x.text}
                  </p>
                </div>
                <b>{duration(x.ms)}</b>
                {x.chat && (
                  <button className="icon" title="Открыть чат" onClick={() => open(x.chat!)}>
                    <ArrowUpRight />
                  </button>
                )}
                {x.id !== activeId && (
                  <button
                    className="icon"
                    title="Изменить время"
                    onClick={() =>
                      edit(
                        x.subject,
                        entries.find((e) => e.id === x.id),
                      )
                    }
                  >
                    <PencilLine />
                  </button>
                )}
              </div>
            )
          })}
        {!sums[day] && <p>В этот день пока нет занятий.</p>}
      </section>
      {!filter && !map && (
        <section className="card">
          <h2>Цели недели</h2>
          <Goals subjects={subjects} entries={entries} day={day} open={(s) => set(s.id)} />
        </section>
      )}
    </div>
  )
}
