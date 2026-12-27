import { useLessonDraft } from './DraftBuffer.tsx'
import { approach } from './adaptation.ts'
import type { Chat, Subject } from './domain.ts'
import type { Attempt } from './learning.ts'
import { preferences, styleHints, type Style } from './tutor.ts'

export function TutorApproach({
  s,
  chat,
  attempts,
  globalRule,
  rules,
  style,
  now,
}: {
  s: Subject
  chat: Chat
  attempts: Attempt[]
  globalRule: string
  rules: () => void
  style: (v: Style) => void
  now: number
}) {
  const draft = useLessonDraft(chat.id, chat.draft)
  const plan = approach(s, chat, attempts, draft, now)
  const hints = styleHints(s.style)
  return (
    <details className="rail-block tutor-approach">
      <summary>Подход · {plan.label}</summary>
      <small>{plan.why}</small>
      <p>{plan.instruction}</p>
      {plan.id !== 'check' && (
        <>
          <small>
            Разово: напиши просьбу в чат или выбери «Объяснить иначе» под ответом. Это не меняет память.
          </small>
          <label>
            Глубина для предмета
            <select
              value={s.style?.depth || 0}
              onChange={(e) => style({ ...s.style, depth: Number(e.target.value) })}
            >
              {preferences.depth.map((label, i) => (
                <option value={i} key={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <details>
            <summary>Память преподавателя</summary>
            <p>Общие правила</p>
            <small>{globalRule || 'Не заданы'}</small>
            <p>{s.name}</p>
            <small>{[s.rule, ...hints].filter(Boolean).join(' · ') || 'Нет отдельных правил'}</small>
            <small>Попыток по теме: {attempts.length}. Изменения правил можно сохранить вручную.</small>
            <button className="link" onClick={rules}>
              Изменить правила
            </button>
          </details>
        </>
      )}
    </details>
  )
}
