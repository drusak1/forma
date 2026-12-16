import { useState } from 'react'
import { dateText, outcomes, type Due, type Step } from './domain.ts'
import { dimensions, results, type Attempt } from './learning.ts'
import type { topicHistory } from './topic.ts'
import { Modal } from './ui.tsx'
export function TopicHistory({
  history,
  step,
  open,
  review,
  retry,
}: {
  history: ReturnType<typeof topicHistory>
  step: Step
  open: (id: string) => void
  review: (d: Due) => void
  retry: (a: Attempt) => void
}) {
  const [show, set] = useState(false)
  const { chats, attempts, errors, due, skills, status } = history
  return (
    <>
      <button className="link" onClick={() => set(true)}>
        История темы · занятий: {chats.length} · попыток: {attempts.length}
      </button>
      {show && (
        <Modal title={step.title} close={() => set(false)}>
          <div className="stack topic-history">
            <small>
              {step.done ? 'Тема зачтена' : 'Тема не зачтена'} · самостоятельно:{' '}
              {attempts.filter((x) => x.result === 3).length} из {attempts.length} · открытых ошибок:{' '}
              {errors.length}
            </small>
            <p>{status}</p>
            {due.map((d) => (
              <button className="outline" key={d.id} onClick={() => review(d)}>
                Повтор · {dateText(d.date)} · {d.title} →
              </button>
            ))}
            {skills.length > 0 && <h3>Навыки по попыткам в теме</h3>}
            {skills.map((g) => (
              <details key={g.name}>
                <summary>
                  {g.name} · {results[g.items[0].result]}
                </summary>
                {g.axes.map((a, i) =>
                  a ? (
                    <button key={i} className="link" onClick={() => open(a.chat)}>
                      {dimensions[i]} · {results[a.result]} · {a.task} →
                    </button>
                  ) : (
                    <small key={i}>{dimensions[i]} · нет данных</small>
                  ),
                )}
              </details>
            ))}
            {chats.length > 0 && <h3>Занятия и повторения</h3>}
            {chats.map((c) => (
              <div key={c.id}>
                <button className="link" onClick={() => open(c.id)}>
                  {dateText(c.date)} · {c.title} →
                </button>
                <small>
                  {c.outcome === undefined ? 'В работе' : outcomes[c.outcome]}
                  {step.done && c.id === step.creditedBy && ' · основание зачёта'}
                </small>
                <p>{c.summary || c.progress?.reason}</p>
                {attempts
                  .filter((a) => a.chat === c.id)
                  .map((a) => (
                    <details key={a.id}>
                      <summary>
                        {a.task} · {results[a.result]}
                      </summary>
                      <p>
                        {a.skill} · {a.reason}
                      </p>
                      {a.error && (
                        <p>
                          {a.fixed ? 'Исправлено' : 'Ошибка'}: {a.error}
                        </p>
                      )}
                      <small>
                        Ответ №{a.turn} · {c.messages[a.turn - 1].content.slice(0, 600)}
                      </small>
                      <button className="link" onClick={() => retry(a)}>
                        Повторить с нуля →
                      </button>
                    </details>
                  ))}
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  )
}
