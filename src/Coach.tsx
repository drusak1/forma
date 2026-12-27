import { studySteps } from './domain.ts'
import { useState } from 'react'
import { dateText, type State, type Subject } from './domain.ts'
import { results } from './learning.ts'
import {
  challenge,
  effectOfChange,
  exercises,
  insertPractice,
  canInsert,
  practiceTitle,
  undoPractice,
  type Kind,
  type Suggestion,
  type Challenge,
} from './coaching.ts'
import { Modal } from './ui.tsx'
export function Coach({
  s,
  r,
  open,
  start,
  change,
  skip,
}: {
  s: Subject
  r: Suggestion
  open: (id: string) => void
  start: (q: Challenge) => void
  change: (s: Subject) => void
  skip: () => void
}) {
  const [preview, set] = useState(false),
    [kind, choose] = useState<Kind>(r.kind)
  const next = studySteps(s).find((t) => !t.done),
    suggestion = { ...r, kind }
  return (
    <section className="hero coach">
      <div className="meta">
        {s.name} · {r.minutes} мин · {exercises[kind][0]}
      </div>
      <h2>{kind === 'mixed' ? 'Проверка без подсказки' : kind === 'redo' ? r.task : r.skill}</h2>
      <p>{r.reason}</p>
      <details>
        <summary>Почему именно это · показать попытки</summary>
        {r.rows.map((a) => (
          <button key={a.id} onClick={() => open(a.chat)}>
            {dateText(a.date)} · {a.task} · {results[a.result]}
          </button>
        ))}
      </details>
      <div className="row">
        <button className="primary" onClick={() => start(challenge(r, kind))}>
          Начать занятие
        </button>
        <button className="subtle" onClick={skip}>
          Другой вариант
        </button>
        <button onClick={() => change({ ...s, dismissed: [r.key, ...(s.dismissed || [])].slice(0, 200) })}>
          Не предлагать
        </button>
      </div>
      <div className="row">
        <select aria-label="Вид повторения" value={kind} onChange={(e) => choose(e.target.value as Kind)}>
          {(Object.keys(exercises) as Kind[]).map((k) => (
            <option key={k} value={k}>
              {exercises[k][0]}
            </option>
          ))}
        </select>
        {!s.change && (
          <button className="link" onClick={() => set(true)}>
            Предложение для плана
          </button>
        )}
      </div>
      {preview && (
        <Modal title="Изменение плана" close={() => set(false)}>
          <div className="stack">
            <p>Добавить перед следующей темой. Уже пройденные темы не меняются.</p>
            <b>
              + {practiceTitle(suggestion)} · {r.minutes} мин
            </b>
            <p>Затем: {next?.title || 'конец плана'}</p>
            <button
              className="primary"
              disabled={!canInsert(s, suggestion)}
              onClick={() => {
                change(insertPractice(s, suggestion, Date.now()))
                set(false)
              }}
            >
              Добавить в план
            </button>
            <button onClick={() => set(false)}>Оставить как есть</button>
          </div>
        </Modal>
      )}
    </section>
  )
}
export function ChangeStatus({ db, s, change }: { db: State; s: Subject; change: (s: Subject) => void }) {
  if (!s.change) return null
  const undo = undoPractice(s, db),
    t = s.steps?.find((t) => t.id === s.change?.stepId)
  return (
    <section className="card row">
      <div className="flex">
        <b>{t ? 'В плане: ' + t.title : 'Рекомендация пересмотрена'}</b>
        <small>{effectOfChange(db, s)}</small>
      </div>
      {t && undo !== s && (
        <button className="link" onClick={() => change(undo)}>
          Отменить добавление
        </button>
      )}
      <button className="link" onClick={() => change({ ...s, change: undefined })}>
        Скрыть отчёт
      </button>
    </section>
  )
}
