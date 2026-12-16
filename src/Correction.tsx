import { useState } from 'react'
import { outcomes, type Chat, type Subject, type Entry } from './domain.ts'
import { stepForChat } from './plan.ts'
import { parseReview, reviewRequest } from './wrapup.ts'
import { Modal } from './ui.tsx'
import { action } from './platform.ts'

// A second opinion updates only the selected result; it never replays completion side effects.
export function Correction({
  chat,
  subject,
  entries,
  model,
  save,
  close,
}: {
  chat: Chat
  subject: Subject
  entries: Entry[]
  model: string
  save: (result: number, summary: string) => void
  close: () => void
}) {
  const [result, set] = useState(chat.outcome!),
    [summary, edit] = useState(chat.summary || ''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function review() {
    wait(true)
    fail('')
    try {
      const r = await action('ask', {
        model,
        purpose: 'wrapup',
        messages: reviewRequest(chat, subject, entries, stepForChat(subject, chat)),
      })
      if (!r.answer) return fail(r.error || 'Нет ответа')
      const value = parseReview(r.answer, chat, subject, entries)
      set(value.outcome)
      edit(value.summary)
    } catch {
      fail('Нет корректной оценки. Попробуй ещё раз или исправь вручную.')
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title="Исправить оценку"
      close={() => {
        if (busy) void action('cancel')
        close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) save(result, summary.trim())
        }}
      >
        <small>
          Сейчас: {outcomes[chat.outcome!]}. Обновятся только оценка и выводы. Зачёт темы, время, конспект и
          повторы останутся прежними.
        </small>
        <label>
          Итог практики
          <select value={result} disabled={busy} onChange={(e) => set(+e.target.value)}>
            {outcomes.map((o, i) => (
              <option key={o} value={i}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <label>
          Выводы
          <textarea
            rows={6}
            maxLength={1200}
            value={summary}
            disabled={busy}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        {error && <small role="alert">{error}</small>}
        {!!model && !!chat.messages.length && (
          <button type="button" className="outline" disabled={busy} onClick={review}>
            {busy ? 'Проверяю переписку…' : 'Переоценить с ИИ'}
          </button>
        )}
        <button className="primary" disabled={busy}>
          Сохранить оценку
        </button>
      </form>
    </Modal>
  )
}
