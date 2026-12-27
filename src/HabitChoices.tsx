import { useEffect, useState } from 'react'
import { action, type Reply } from './platform.ts'
import type { State } from './domain.ts'
import type { Edit } from './journal.ts'
import { begin, habitChoices } from './strategy.ts'

type Props = { db: State; today: string; apply: Edit; folder?: boolean }
export function HabitChoices({ db, today, apply, folder }: Props) {
  const [options, set] = useState<Reply['habitOptions']>(),
    [error, warn] = useState(''),
    [version, reload] = useState(0),
    [selected, select] = useState(''),
    [problem, report] = useState('')
  useEffect(() => {
    if (!folder) return
    let live = true
    void action('habit-options').then((r) => {
      if (live) {
        set(r.habitOptions)
        warn(r.error || '')
      }
    })
    const focus = () => {
      if (!selected) reload((n) => n + 1)
    }
    window.addEventListener('focus', focus)
    return () => {
      live = false
      window.removeEventListener('focus', focus)
    }
  }, [folder, version, !!selected])
  const choices = habitChoices(db, options?.items || []),
    choice = choices.find((c) => c.id === selected)
  function pick(id: string) {
    select(id)
    report('')
  }
  return (
    <div className="stack habit-choices">
      <div>
        <h2>Выбери одну привычку</h2>
        <small>
          Из плана за все годы{folder ? ' и из Obsidian' : ''}. Выбор открывает настройки, но не запускает
          цикл.
        </small>
      </div>
      <div className="plan-fields">
        {choices.map((c) => (
          <button
            type="button"
            className="outline habit-option"
            aria-pressed={selected === c.id}
            key={c.id}
            onClick={() => pick(c.id)}
          >
            <strong>{c.title}</strong>
            <small>
              {c.month && `${c.month} · `}
              {c.template ? 'Готовый вариант из Obsidian' : 'Из плана'}
            </small>
          </button>
        ))}
      </div>
      <div className="row">
        <button className="link" onClick={() => pick('+')}>
          Своя привычка
        </button>
        {folder && (
          <button
            className="link"
            onClick={() => {
              pick('')
              reload((v) => v + 1)
            }}
          >
            Обновить из Obsidian
          </button>
        )}
      </div>
      {folder && (
        <small>
          {options?.label || 'Привычки/Варианты.md'}
          {options && !options.exists ? ' · файл пока не создан' : ''}
        </small>
      )}
      {error && <small role="alert">{error}</small>}
      {options?.issues.map((v, i) => (
        <small key={i} role="alert">
          {v}
        </small>
      ))}
      {(choice || selected === '+') && (
        <form
          key={selected + JSON.stringify(choice?.template)}
          className="stack jr-habit"
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget),
              field = (k: string) => String(data.get(k) || '').trim(),
              cue = field('cue'),
              minimum = field('minimum'),
              minutes = Number(field('minutes'))
            if (!cue || !minimum || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440)
              return report('Проверь действие, минимум и длительность.')
            const subject = field('subject') || undefined
            apply((d) =>
              begin(d, today, { start: today, milestone: choice?.milestone, cue, minimum, minutes, subject }),
            )
          }}
        >
          <b>{choice?.title || 'Своя привычка'}</b>
          <label>
            Сигнал → действие
            <input
              defaultValue={choice?.template?.cue || choice?.title}
              placeholder="После кофе открываю задачу"
              name="cue"
              required
              maxLength={200}
            />
          </label>
          <label>
            Минимум на 2 минуты
            <input
              defaultValue={choice?.template?.minimum}
              name="minimum"
              required
              maxLength={200}
              placeholder="Записать первую идею"
            />
          </label>
          <div className="plan-fields">
            <label>
              Обычная версия, минут
              <input
                defaultValue={choice?.template?.minutes}
                type="number"
                min="1"
                max="1440"
                required
                name="minutes"
              />
            </label>
            <label>
              Предмет
              <select name="subject">
                <option value="">Без привязки</option>
                {db.subjects
                  .filter((s) => !s.archived)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <small>
            Старт сегодня, независимо от месяца в плане. Минимум засчитывается. Отмечай на «Сегодня» или в
            дневнике.
          </small>
          {problem && <small role="alert">{problem}</small>}
          <div className="row">
            <button className="primary">Начать сегодня · 28 дней</button>
            <button type="button" className="link" onClick={() => pick('')}>
              Отмена
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
