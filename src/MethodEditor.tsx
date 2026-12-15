import { useState } from 'react'
import { Modal } from './ui.tsx'
import { activeMethod } from './method.ts'
import type { Subject } from './domain.ts'
import type { Reply } from './platform.ts'

type Props = {
  subject: Subject
  close: () => void
  save: (text: string) => void
  generate?: () => Promise<Reply>
  demo: boolean
  settings: () => void
}
export function MethodEditor({ subject, close, save, generate, demo, settings }: Props) {
  const [text, setText] = useState(activeMethod(subject) || '')
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [suggestion, suggest] = useState('')
  async function request() {
    if (!generate || pending) return
    setPending(true)
    setError('')
    try {
      const result = await generate()
      if (result.answer?.trim()) suggest(result.answer.trim())
      else setError(result.error || 'Не удалось подготовить методику. Попробуй ещё раз.')
    } finally {
      setPending(false)
    }
  }
  return (
    <Modal title="Методика преподавания" close={close}>
      <div className="stack">
        <div>
          <h3>{subject.name}</h3>
          <p>{subject.goal}</p>
        </div>
        <p>
          Преподаватель подбирает объяснения, практику и проверку по цели и твоим ответам. Можно ничего не
          настраивать.
        </p>
        {subject.method && !activeMethod(subject) && (
          <details>
            <summary>Предыдущая методика отключена: цель изменилась</summary>
            <p>{subject.method.text}</p>
            <button className="link" onClick={() => setText(subject.method!.text)}>
              Взять за основу
            </button>
          </details>
        )}
        {suggestion ? (
          <section className="stack">
            <b>Предложение ChatGPT · ещё не сохранено</b>
            <div style={{ whiteSpace: 'pre-wrap' }}>{suggestion}</div>
            <div className="row">
              <button
                className="outline"
                onClick={() => {
                  setText(suggestion)
                  suggest('')
                }}
              >
                Взять за основу
              </button>
              <button onClick={() => suggest('')}>Отклонить</button>
            </div>
          </section>
        ) : (
          <>
            <label>
              Дополнительные инструкции для этого предмета
              <textarea
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Например, сначала предложи мне разобрать реальный случай, затем объясни недостающую теорию."
                maxLength={3000}
              />
            </label>
            {generate ? (
              <div>
                <button className="outline" disabled={pending} onClick={request}>
                  {pending ? 'Подбираю подход…' : 'Предложить методику по цели'}
                </button>
                <p>
                  <small>
                    Один запрос в ChatGPT: название, цель, правила, материалы и до трёх итогов занятий. Без
                    конспекта и переписок.
                  </small>
                </p>
              </div>
            ) : (
              !demo && (
                <button className="link" onClick={settings}>
                  Подключить ChatGPT для генерации
                </button>
              )
            )}
            {error && <div role="alert">{error}</div>}
            {text.length > 3000 && <small>Сократи текст до 3 000 знаков.</small>}
            <div className="row">
              <button
                className="primary"
                disabled={pending || text.length > 3000}
                onClick={() => save(text.trim())}
              >
                Сохранить методику
              </button>
              {text && (
                <button disabled={pending} onClick={() => setText('')}>
                  Очистить
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
