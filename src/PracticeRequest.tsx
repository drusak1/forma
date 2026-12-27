import { useRef, useState } from 'react'
import type { Chat, Subject } from './domain.ts'
import { parsePractice, practiceRequest } from './homework.ts'
import { action } from './platform.ts'
import './homework.css'

// The instruction and the editable assignment are separate. Only the latter is saved.
export function PracticeRequest({
  lesson,
  subject,
  model,
  text,
  change,
  pending,
  wait,
  blocked = false,
}: {
  lesson: Chat
  subject: Subject
  model: string
  text: string
  change: (value: string) => void
  pending: boolean
  wait: (value: boolean) => void
  blocked?: boolean
}) {
  const [wish, write] = useState('')
  const [undo, restore] = useState<string>()
  const [error, warn] = useState('')
  const cancelled = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  async function ask() {
    if (!model || blocked || pending) return
    warn('')
    wait(true)
    cancelled.current = false
    try {
      const reply = await action('ask', {
        purpose: 'homework',
        model,
        subject: subject.id,
        messages: practiceRequest(subject, lesson, wish, text.trim()),
      })
      if (cancelled.current) return
      if (!reply.answer) return warn(reply.error || 'Нет ответа. Попробуй ещё раз.')
      const next = parsePractice(reply.answer, lesson, text.trim())
      restore(text)
      change(next)
    } catch (e) {
      if (!cancelled.current)
        warn(
          e instanceof Error && e.message === 'duplicate'
            ? 'Тьютор повторил задание. Уточни пожелание или попробуй ещё раз.'
            : 'Не удалось получить список задач. Попробуй ещё раз или запиши вручную.',
        )
    } finally {
      wait(false)
    }
  }
  return (
    <div className="hw-request">
      <label>
        Что хочешь отработать?
        <textarea
          ref={field}
          rows={3}
          maxLength={1200}
          value={wish}
          disabled={pending}
          placeholder="Например: дай 3 новые задачи как на собеседовании. Без подсказок и повторного доказательства."
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {!wish && (
        <div className="row">
          {[
            [
              'Больше практики',
              'Дай 3 новые задачи от простой к сложной. Хочу больше практики, без пересказа теории.',
            ],
            [
              'Как на собеседовании',
              'Дай 3 новые задачи как на собеседовании, с нарастающей сложностью. Хочу решить их сам, без подсказок и повторного доказательства.',
            ],
          ].map(([label, sample]) => (
            <button
              key={label}
              type="button"
              className="link"
              disabled={pending}
              onClick={() => {
                write(sample)
                field.current?.focus()
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="row">
        {pending ? (
          <>
            <span role="status">Подбираю задачи…</span>
            <button
              type="button"
              className="link"
              onClick={() => {
                cancelled.current = true
                void action('cancel')
              }}
            >
              Отменить запрос
            </button>
          </>
        ) : (
          <button type="button" className="outline" disabled={blocked || !model} onClick={ask}>
            {text.trim() ? 'Переделать по пожеланию' : 'Предложить задания'}
          </button>
        )}
        {undo !== undefined && !pending && (
          <button
            className="link"
            type="button"
            onClick={() => {
              change(undo)
              restore(undefined)
              warn('')
            }}
          >
            {undo ? 'Вернуть прошлый вариант' : 'Убрать вариант'}
          </button>
        )}
      </div>
      {error && <small role="alert">{error}</small>}
      <small>
        {blocked ? 'Дождись завершения текущего запроса. ' : ''}По кнопке в ChatGPT уйдут пожелание, предмет и
        его цель, тема, итог, названия задач, до 12 последних реплик и текст задания ниже.
      </small>
    </div>
  )
}
