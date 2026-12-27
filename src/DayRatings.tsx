import { dateText, shift } from './domain.ts'
import type { DiaryDay } from './journal.ts'
const scales = {
  mood: ['Настроение', 'Очень плохое', 'Плохое', 'Нейтральное', 'Хорошее', 'Отличное'],
  vitality: ['Энергия', 'Нет сил', 'Мало сил', 'Средне', 'Бодро', 'Много сил'],
} as const
export function DayRatings({
  day,
  days,
  save,
}: {
  day: string
  days: Record<string, DiaryDay>
  save: (patch: DiaryDay) => boolean
}) {
  const dates = Array.from({ length: 7 }, (_, i) => shift(day, i - 6))
  return (
    <div className="day-ratings">
      {(['mood', 'vitality'] as const).map((key) => {
        const labels = scales[key],
          title = labels[0],
          value = days[day]?.[key],
          values = dates.flatMap((d) => days[d]?.[key] ?? [])
        const mean = values.length
          ? (values.reduce((a, b) => a + b, 0) / values.length).toLocaleString('ru-RU', {
              maximumFractionDigits: 1,
            })
          : '—'
        return (
          <div className="rating-block" key={key} role="group" aria-label={title}>
            <div className="row">
              <b>{title}</b>
              <small>{value ? labels[value] : `${labels[1]} → ${labels[5]}`}</small>
            </div>
            <div className="rating-scale">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  className={value === n ? 'primary' : 'outline'}
                  title={labels[n]}
                  key={n}
                  aria-label={`${title} · ${n} · ${labels[n]}`}
                  aria-pressed={value === n}
                  onClick={() => save({ [key]: value === n ? undefined : n })}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="rating-week">
              <small>
                За 7 дней: {mean} · отметок {values.length}
              </small>
              <div className="rating-bars" aria-label={`${title} за неделю`}>
                {dates.map((d) => {
                  const n = days[d]?.[key]
                  return (
                    <span
                      key={d}
                      title={dateText(d) + ' · ' + (n ? `${n}/5` : 'Нет оценки')}
                      style={{ height: n ? n * 4 : 2, opacity: n ? 1 : 0.22 }}
                    />
                  )
                })}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
