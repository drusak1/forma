import { LessonFiles } from './LessonFiles.tsx'
import { useState } from 'react'
import { Check, ChevronDown, Play, Plus, RotateCcw } from 'lucide-react'
import { studySteps, type Chat, type Step, type Subject } from './domain.ts'
import { routeStats, stepForChat } from './plan.ts'

export function StudyPlan({
  subject,
  files,
  clearFocus,
  chats,
  edit,
  start,
  toggle,
}: {
  subject: Subject
  files?: boolean
  clearFocus?: () => void
  chats: Chat[]
  edit: () => void
  start: (step: Step, pending?: Chat) => void
  toggle: (step: Step) => void
}) {
  const [expanded, expand] = useState(false)
  const original = subject.steps || []
  const steps = studySteps(subject)
  const { done, total, percent, next } = routeStats(steps)
  const offset =
    expanded || total <= 5 ? 0 : Math.min(Math.max(steps.findIndex((x) => !x.done) - 1, 0), total - 5)
  const visible = expanded ? steps : steps.slice(offset, offset + 5)
  const unfinished = new Map<string, Chat>()
  for (const chat of chats) {
    if (chat.outcome !== undefined) continue
    const step = stepForChat(subject, chat)
    if (step && !unfinished.has(step.id)) unfinished.set(step.id, chat)
  }
  return (
    <section className="card study-plan" aria-label="План обучения">
      <header>
        <h2>План обучения</h2>
        <button className={total ? 'link' : 'primary'} onClick={edit}>
          {total ? (
            'Изменить план'
          ) : (
            <>
              <Plus />
              Составить план
            </>
          )}
        </button>
      </header>
      {!total ? (
        <p>
          Добавь темы вручную или попроси ChatGPT составить план по цели. Здесь появятся этапы и прогресс.
        </p>
      ) : (
        <>
          {subject.focus?.length ? (
            <div className="row">
              <b>
                Выбранный маршрут · {steps.length} из {original.length}
              </b>
              <button className="link" onClick={clearFocus}>
                Вернуть полный план
              </button>
            </div>
          ) : null}
          <div className="row plan-count">
            <span>
              Пройдено тем:{' '}
              <b>
                {done} из {total}
              </b>
            </span>
            <b>{percent}%</b>
          </div>
          <progress aria-label="Пройдено тем" max={total} value={done} />
          <small>
            {next
              ? 'Тьютор отмечает достигнутые цели. Процент программы — доля завершённых тем.'
              : 'Все темы пройдены. Можно добавить новые или вернуться к практике.'}
          </small>
          <ol start={offset + 1}>
            {visible.map((step) => {
              const pending = unfinished.get(step.id)
              return (
                <li key={step.id} className={'row ' + (step.done ? 'passed' : next === step ? 'next' : '')}>
                  <button
                    role="checkbox"
                    aria-checked={step.done}
                    className="step-check"
                    aria-label={step.title}
                    onClick={() => toggle(step)}
                  >
                    {step.done ? <Check /> : original.indexOf(step) + 1}
                  </button>
                  <div className="flex">
                    <small>
                      {step.track}
                      {!step.done && step.partial
                        ? ` · В работе · ${step.partial}%`
                        : step === next
                          ? ' · Следующая тема'
                          : ''}
                    </small>
                    <b>{step.title}</b>
                  </div>
                  {files && <LessonFiles id={subject.id} step={step} />}
                  <button className="link" onClick={() => start(step, pending)}>
                    {pending ? (
                      <>
                        <Play />
                        Продолжить
                      </>
                    ) : step.done ? (
                      <>
                        <RotateCcw />
                        Повторить
                      </>
                    ) : (
                      <>
                        <Play />
                        Начать
                      </>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>
          {total > 5 && (
            <button className="link" aria-expanded={expanded} onClick={() => expand(!expanded)}>
              <ChevronDown />
              {expanded ? 'Свернуть план' : `Показать весь план (${total})`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
