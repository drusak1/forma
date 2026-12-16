import { useState } from 'react'
import { ArrowUpRight, Bell, ChevronDown } from 'lucide-react'
import { dateText, shift, type Subject } from './domain.ts'
import { read, save } from './platform.ts'

// Optional device-only checklist. Never merge it into the portable learning state.
type Reminder = {
  day: string
  title: string
  groups: { subject: string; tasks: string[] }[]
  checked: string[]
  note: string
}
export function LocalReminder({
  today,
  subjects,
  open,
}: {
  today: string
  subjects: Subject[]
  open: (s: Subject) => void
}) {
  const [item, setItem] = useState(() => read<Reminder>('localReminder'))
  const [error, warn] = useState(false)
  if (!item || item.day > shift(today, 1)) return null
  const groups = item.groups.flatMap((group) => {
    const course = subjects.find((s) => s.id === group.subject)
    return course ? [{ course, tasks: group.tasks }] : []
  })
  if (!groups.length) return null
  const total = groups.reduce((n, g) => n + g.tasks.length, 0)
  const done = groups.reduce(
    (n, g) => n + g.tasks.filter((_, i) => item.checked.includes(`${g.course.id}:${i}`)).length,
    0,
  )
  function update(next: Reminder | null) {
    try {
      save('localReminder', next)
      setItem(next)
      warn(false)
    } catch {
      warn(true)
    }
  }
  const label = item.day === today ? 'Сегодня' : item.day > today ? 'Завтра' : dateText(item.day)
  return (
    <details key={today} open={today >= item.day} className="card local-reminder">
      <summary>
        <Bell size={17} />
        <b>{item.title}</b>
        <span>
          {label} · {done} из {total}
        </span>
        <ChevronDown size={16} />
      </summary>
      <div className="reminder-columns">
        {groups.map(({ course, tasks }) => (
          <div key={course.id}>
            <button className="link" onClick={() => open(course)}>
              {course.name}
              <ArrowUpRight size={14} />
            </button>
            {tasks.map((task, i) => {
              const id = `${course.id}:${i}`,
                checked = item.checked.includes(id)
              return (
                <label key={id}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      update({
                        ...item,
                        checked: checked ? item.checked.filter((x) => x !== id) : [...item.checked, id],
                      })
                    }
                  />
                  <span>{task}</span>
                </label>
              )
            })}
          </div>
        ))}
      </div>
      <textarea
        rows={2}
        maxLength={3000}
        aria-label="Личная заметка к проверке"
        placeholder="Что сработало? Где пришлось поправить тьютора или приложение?"
        value={item.note}
        onChange={(e) => update({ ...item, note: e.target.value })}
      />
      <div className="row">
        <small className="flex">Только на этом Mac · галочка означает «проверил», не зачёт темы.</small>
        <button
          className="link"
          onClick={() => {
            if (
              confirm('Убрать напоминание вместе с отметками и комментарием? Учебный прогресс не изменится.')
            )
              update(null)
          }}
        >
          Убрать напоминание
        </button>
      </div>
      {error && <small role="alert">Не удалось сохранить изменение на этом Mac.</small>}
    </details>
  )
}
