import { useState } from 'react'
import { duration, dateText, type State, type Subject } from './domain.ts'
import { compare } from './metrics.ts'
import { results } from './learning.ts'
export function Analytics({
  db,
  s,
  day,
  open,
}: {
  db: State
  s: Subject
  day: string
  open: (id: string) => void
}) {
  const [days, range] = useState(30)
  const [now, prior] = compare(db, s, day, days)
  const metrics = [
    ['Время', duration(now.ms), duration(prior.ms)],
    ['Дней с занятиями', now.days, prior.days],
    ['Попыток', now.rows.length, prior.rows.length],
    ...results.map((r, i) => [r, now.count[i], prior.count[i]]),
    ['Ошибки в работе', now.open, prior.open],
    ['Исправлено', now.fixed, prior.fixed],
  ]
  const percent = (k: string, r: typeof now) => {
    const a = r.bySkill.get(k)
    return a ? `${a.solo} из ${a.n} · ${Math.round((100 * a.solo) / a.n)}%` : '—'
  }
  return (
    <div className="analysis-panel">
      <div className="row">
        {[7, 30, 90].map((n) => (
          <button key={n} className={n === days ? 'primary' : 'outline'} onClick={() => range(n)}>
            {n} дней
          </button>
        ))}
      </div>
      <small>
        {dateText(now.start)} — {dateText(now.end)} · сравнение с {dateText(prior.start)} —{' '}
        {dateText(prior.end)}
      </small>
      <div className="skill-scroll">
        <table>
          <thead>
            <tr>
              <th>Показатель</th>
              <th>Сейчас</th>
              <th>Ранее</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(([title, a, b]) => (
              <tr key={title}>
                <td>{title}</td>
                <td>{a}</td>
                <td>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Самостоятельное применение</h3>
      <small>
        Только попытки применения навыка. Задания могут различаться по сложности. Прочерк — нет проверок.
      </small>
      {![...now.bySkill, ...prior.bySkill].length && <p>Пока нет проверенных попыток применения.</p>}
      {[...new Set([...now.bySkill.keys(), ...prior.bySkill.keys()])].map((k) => (
        <details key={k}>
          <summary>
            {k} · {percent(k, now)} / ранее {percent(k, prior)}
          </summary>
          {[...now.rows, ...prior.rows]
            .filter((a) => a.skill.toLowerCase() === k && a.axes.includes(1))
            .map((a) => (
              <button key={a.id} onClick={() => open(a.chat)}>
                {dateText(a.date)} · {a.task} · {results[a.result]}
              </button>
            ))}
        </details>
      ))}
    </div>
  )
}
