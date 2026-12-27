import { memo, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight, FlaskConical, Lightbulb } from 'lucide-react'
import { dateText } from './domain.ts'
import { action } from './platform.ts'
import { Modal, Rich } from './ui.tsx'
import { DraftBuffer } from './DraftBuffer.tsx'
import { drawLab, started, labById, type LabEntry } from './dailyLabs.ts'
import './daily-lab.css'

import { DailyReading } from './DailyReading.tsx'
import { useDaily } from './useDaily.ts'
export const DailyLab = memo(function DailyLab({
  today,
  model,
  blocked,
  hideLab,
  hideRead,
}: {
  hideLab?: boolean
  hideRead?: boolean
  today: string
  model: string
  blocked: boolean
}) {
  const { journal, opened, open, error, load, update } = useDaily('dailyLabs', today, drawLab)
  const daily = journal[today],
    pick = labById.get(daily?.id)
  const entry = journal[opened],
    task = labById.get(entry?.id)
  const dates = Object.keys(journal)
    .filter((d) => labById.has(journal[d].id) && (d === today || d === opened || started(journal[d])))
    .sort()
    .reverse()
  return (
    <>
      {daily && pick && (
        <div className="daily-pair">
          {!hideLab && (
            <button type="button" className="daily-start" onClick={() => open(today)}>
              <span className="daily-mark">{daily.checked.length === 3 ? <Check /> : <FlaskConical />}</span>
              <span className="flex">
                <small>
                  Задача дня · {pick.area} · ~{pick.minutes} мин
                </small>
                <strong>{pick.title}</strong>
              </span>
              <span className="daily-count">
                {daily.checked.length === 3
                  ? 'Готово'
                  : daily.checked.length
                    ? `${daily.checked.length} / 3`
                    : 'Открыть'}
              </span>
              <ChevronRight size={17} />
            </button>
          )}
          {!hideRead && <DailyReading today={today} labId={daily.id} />}
        </div>
      )}
      {error && !opened && (
        <p role="alert">
          {error}{' '}
          <button className="link" onClick={() => load(today)}>
            Повторить
          </button>
        </p>
      )}
      {entry && task && (
        <Modal title="Задача дня" close={() => open('')}>
          <section className="daily-body" key={opened}>
            {dates.length > 1 && (
              <label>
                Журнал экспериментов
                <select
                  aria-label="Журнал экспериментов"
                  value={opened}
                  onChange={(e) => open(e.target.value)}
                >
                  {dates.map((d) => (
                    <option key={d} value={d}>
                      {d === today
                        ? 'Сегодня'
                        : dateText(d, { day: 'numeric', month: 'short', year: 'numeric' })}{' '}
                      · {labById.get(journal[d].id)?.title} · {journal[d].checked.length}/3
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div>
              <small>
                {task.area} · ~{task.minutes} мин ·{' '}
                {entry.checked.length === 3 ? 'Готово' : `Шагов: ${entry.checked.length} из 3`}
              </small>
              <h3>{task.title}</h3>
              <p>{task.goal}</p>
            </div>
            <div className="daily-steps">
              {task.steps.map((text, i) => (
                <label className="row" key={i}>
                  <input
                    type="checkbox"
                    checked={entry.checked.includes(i)}
                    onChange={(e) =>
                      update(opened, {
                        checked: e.target.checked
                          ? [...entry.checked, i]
                          : entry.checked.filter((n) => n !== i),
                      })
                    }
                  />
                  <span>{text}</span>
                </label>
              ))}
            </div>
            <div className="daily-output">
              <b>Что должно получиться</b>
              <p>{task.result}</p>
            </div>
            <div className="row">
              <button className="link" onClick={() => void action('link', task.url)}>
                {task.label} <ArrowUpRight size={15} />
              </button>
            </div>
            {model && <LabHint key={entry.checked.join(',')} row={entry} model={model} blocked={blocked} />}
            <DraftBuffer value={entry.note} save={(note) => update(opened, { note })}>
              {(input) => (
                <label>
                  Результат и наблюдения
                  <textarea
                    {...input}
                    rows={3}
                    maxLength={3000}
                    placeholder="Цифры, вывод или ссылка на эксперимент…"
                  />
                </label>
              )}
            </DraftBuffer>
            {error && <p role="alert">{error}</p>}
            <small>
              Журнал хранится на этом Mac. Завтра будет другая задача. Пропуски не попадают в домашку.
            </small>
          </section>
        </Modal>
      )}
    </>
  )
})
function LabHint({ row, model, blocked }: { row: LabEntry; model: string; blocked: boolean }) {
  const [text, setText] = useState(''),
    [waiting, wait] = useState(false)
  const task = labById.get(row.id)!
  const step = task.steps.findIndex((_, i) => !row.checked.includes(i))
  async function hint() {
    wait(true)
    try {
      const r = await action('ask', {
        model,
        purpose: 'daily-lab',
        messages: [
          {
            role: 'developer',
            content:
              'Ты наставник по ML-инженерии. Дай короткую подсказку на русском для указанного шага: с чего начать, один конкретный приём и как проверить себя. Учитывай Mac Apple Silicon без CUDA. Не давай готовое решение, не выдумывай измерения. До 120 слов.',
          },
          {
            role: 'user',
            content: JSON.stringify({ task: task.title, goal: task.goal, steps: task.steps, step: step + 1 }),
          },
        ],
      })
      setText(r.answer || r.error || 'Подсказка пока недоступна.')
    } catch {
      setText('Не удалось получить подсказку.')
    } finally {
      wait(false)
    }
  }
  if (step < 0) return null
  return (
    <div>
      <button className="outline" disabled={blocked || waiting} onClick={hint}>
        <Lightbulb size={15} />
        {waiting ? 'Жду подсказку…' : `Подсказка ИИ · шаг ${step + 1}`}
      </button>
      <small className="daily-private">В ИИ уйдёт только условие и номер шага, без заметок.</small>
      {text && <Rich text={text} links={false} />}
    </div>
  )
}
