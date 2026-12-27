import { useState } from 'react'
import { type Chat, type State } from './domain.ts'
import type { Edit } from './journal.ts'
import { canonical, decideConcept, pendingConcepts, weekEvidence, type Suggestion } from './knowledge.ts'
type Props = { db: State; today: string; apply: Edit; chat: Chat }
function Candidate({ db, today, apply, chat, item }: { item: Suggestion } & Props) {
  const [term, name] = useState(item.term),
    [definition, define] = useState(item.definition),
    [section, group] = useState(item.section)
  const duplicate = db.journal?.cards?.some(
    (t) => t.subject === chat.subject && canonical(t.term) === canonical(term),
  )
  return (
    <div className="jr-line stack">
      <small>Из объяснения тьютора · реплика {item.turn}</small>
      <blockquote>{item.quote}</blockquote>
      <label>
        Понятие
        <input maxLength={200} value={term} onChange={(e) => name(e.target.value)} />
      </label>
      <label>
        Раздел
        <input maxLength={80} value={section} onChange={(e) => group(e.target.value)} />
      </label>
      <label>
        Объяснение и пример
        <textarea maxLength={4000} rows={3} value={definition} onChange={(e) => define(e.target.value)} />
      </label>
      {duplicate && <small>Такое понятие уже есть в этом предмете.</small>}
      <div className="row">
        <button
          className="primary"
          disabled={!!duplicate || !term.trim() || !definition.trim()}
          onClick={() => apply((d) => decideConcept(d, chat.id, item, today, { term, definition, section }))}
        >
          В базу и повторение
        </button>
        <button className="link" onClick={() => apply((d) => decideConcept(d, chat.id, item, today))}>
          Пропустить понятие
        </button>
      </div>
    </div>
  )
}
export function ConceptInbox(props: Props) {
  const items = pendingConcepts(props.db, props.chat)
  if (!items.length) return null
  return (
    <details className="jr">
      <summary>
        Предложенные понятия · {items.length} · {props.chat.title}
      </summary>
      <small>Проверь объяснение. В повторение попадут только сохранённые карточки, начиная с завтра.</small>
      {items.map((x) => (
        <Candidate {...props} item={x} key={JSON.stringify(x)} />
      ))}
    </details>
  )
}
export function WeeklyEvidence({
  db,
  today,
  open,
  owner,
}: {
  db: State
  today: string
  open: (id: string) => void
  owner: string
}) {
  const groups = weekEvidence(db, today).filter((x) => !owner || x.subject === owner)
  if (!groups.length) return null
  return (
    <section className="card stack">
      <h2>Практика за 7 дней</h2>
      <small>
        По попыткам в завершённых уроках. Ошибки сгруппированы по навыку, исправленные не учитываются.
      </small>
      {groups.map((g) => (
        <div key={g.subject + ':' + g.name} className="jr-line">
          <b>
            {g.owner} · {g.name}
          </b>
          <p>
            Самостоятельно: {g.independent} из {g.attempts}
            {g.errors > 0 && ` · ${g.errors > 1 ? 'Повторные трудности' : 'Ошибки'}: ${g.errors}`}
          </p>
          {g.latest && (
            <>
              <p>{g.latest}</p>
              <button className="link" onClick={() => open(g.chat)}>
                К попытке
              </button>
            </>
          )}
        </div>
      ))}
    </section>
  )
}
