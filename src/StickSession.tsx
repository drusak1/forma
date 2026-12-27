import { useState, useRef, useEffect } from 'react'
import { Modal } from './ui.tsx'
import { action } from './platform.ts'
import type { Prompt, Rating } from './journal.ts'
import { stickRequest, stickResponse, type Step, type Verdict } from './stick.ts'
export function StickSession({
  subject,
  item,
  model,
  finish,
  close,
}: {
  subject: string
  item: Prompt
  model: string
  finish: (score: Rating['score'], ai?: boolean) => void
  close: () => void
}) {
  const [question, setQuestion] = useState(item.question),
    [answer, write] = useState(''),
    [hint, setHint] = useState(''),
    [shown, show] = useState(false),
    [feedback, setFeedback] = useState<Verdict>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [retry, setRetry] = useState(false),
    [generated, changed] = useState(false)
  const run = useRef(0)
  useEffect(
    () => () => {
      run.current++
    },
    [],
  )
  async function ask(step: Step) {
    if (!model || busy || shown || feedback || (step === 'grade' && !answer.trim())) return
    const ticket = ++run.current
    wait(true)
    fail('')
    try {
      const r = await action('ask', {
        purpose: 'stick',
        model,
        messages: stickRequest(step, subject, item, question, answer, hint),
      })
      if (run.current !== ticket) return
      const result = stickResponse(step, r.answer || '', !!hint || retry)
      if (step === 'question') {
        setQuestion(result.text)
        changed(true)
      } else if (step === 'hint') setHint(result.text)
      else setFeedback(result)
    } catch {
      if (run.current === ticket)
        fail(
          'Не получилось получить надёжный ответ. Попробуй ещё раз или сверься с записью. Интервал не изменился.',
        )
    } finally {
      if (run.current === ticket) wait(false)
    }
  }
  function stop() {
    run.current++
    wait(false)
    void action('cancel')
  }
  const labels = ['Не вспомнил', 'С опорой', 'Сам'] as const
  return (
    <Modal
      title="Вспомни без подсказки"
      close={() => {
        if (busy) stop()
        close()
      }}
    >
      <div className="jr stack">
        <small>{subject} · до 5 мин</small>
        <h2>{item.title}</h2>
        <p className="jr-answer">{question}</p>
        {hint && <p className="jr-answer">Подсказка: {hint}</p>}
        <textarea
          aria-label="Попытка по памяти"
          placeholder="Ответь вслух или здесь. Черновик не сохраняется."
          rows={4}
          maxLength={4000}
          value={answer}
          readOnly={busy || !!feedback || shown}
          onChange={(e) => write(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <div className="row" role="status">
            Тьютор думает…
            <button className="link" onClick={stop}>
              Остановить
            </button>
          </div>
        ) : (
          <>
            {!shown && !feedback && model && (
              <>
                <small>
                  По кнопке ИИ получит тему, запись для сверки, вопрос и текущую попытку. Дневник и история
                  чата не отправляются.
                </small>
                <div className="row">
                  {!generated && !answer.trim() && !hint && !retry && (
                    <button className="outline" onClick={() => ask('question')}>
                      Новый пример с ИИ
                    </button>
                  )}
                  {!hint && (
                    <button className="outline" onClick={() => ask('hint')}>
                      Одна подсказка
                    </button>
                  )}
                  <button className="primary" disabled={!answer.trim()} onClick={() => ask('grade')}>
                    Проверить с ИИ
                  </button>
                </div>
              </>
            )}
            {feedback && (
              <div className="stack">
                <p className="jr-answer">{feedback.text}</p>
                <div className="row">
                  {feedback.score !== null && (
                    <button className="primary" onClick={() => finish(feedback.score!, true)}>
                      Принять оценку · {labels[feedback.score]}
                    </button>
                  )}
                  {!shown && (
                    <button
                      className="outline"
                      onClick={() => {
                        setRetry(true)
                        setFeedback(undefined)
                      }}
                    >
                      Попробовать ещё раз
                    </button>
                  )}
                </div>
              </div>
            )}
            {!shown ? (
              <button
                className="outline"
                onClick={() => {
                  fail('')
                  show(true)
                }}
              >
                Сверить с записью
              </button>
            ) : (
              <>
                <small>Запись из прошлого занятия, не обязательно ответ на новый пример.</small>
                <div className="jr-answer">{item.answer}</div>
                <p>Как получилось? Эта оценка влияет только на интервал повторения.</p>
                <div className="row">
                  {labels.map((label, i) => (
                    <button key={label} className="outline" onClick={() => finish(i as Rating['score'])}>
                      {label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
