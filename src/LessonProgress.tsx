import { lessonPercent } from './progress.ts'
import type { Chat, Subject } from './domain.ts'
import { stepForChat } from './plan.ts'
export function LessonProgress({
  chat,
  s,
  assess,
  pending,
  disabled,
}: {
  chat: Chat
  s: Subject
  assess: () => void
  pending: boolean
  disabled: boolean
}) {
  const p = chat.progress,
    step = stepForChat(s, chat),
    finished = chat.outcome !== undefined,
    percent = p ? lessonPercent(p) : 0
  const current = step?.done ? 100 : Math.max(step?.partial || 0, p?.topic || 0)
  if (!p && finished) return null
  return (
    <div className="live-plan">
      <details>
        <summary>
          <b>
            {finished ? 'Занятие завершено' : 'Урок'}
            {p ? ` · ${percent}%` : ''}
          </b>
          {p && <progress value={percent} max={100} aria-label="Этапы урока" />}
          <span className="clip">
            {p
              ? `${p.plan.filter((x) => x.turn).length} из ${p.plan.length} · ${p.plan.find((x) => !x.turn)?.label || 'Этапы пройдены'}`
              : chat.messages.length
                ? 'Без оценки'
                : 'План появится с ответом тьютора'}
          </span>
          {step && <b>Тема · {current}%</b>}
        </summary>
        {p?.plan.map((x, i) => (
          <div key={i} className="milestone">
            <span>{x.turn ? '✓' : '○'}</span> {x.label}
          </div>
        ))}
        <small>
          {p?.reason || 'Процент урока — доля пройденных этапов. Тема может занять несколько занятий.'}
        </small>
      </details>
      {!finished &&
        !!chat.messages.length &&
        chat.messages.at(-1)?.role === 'assistant' &&
        (!p || percent === 100) && (
          <button
            className="link"
            title="Тьютор проверит переписку и закроет занятие, если цель достигнута"
            disabled={disabled}
            onClick={assess}
          >
            {pending ? 'Оцениваю…' : 'Оценить по переписке'}
          </button>
        )}
    </div>
  )
}
