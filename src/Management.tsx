import { useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { dateText, outcomes, type Chat, type Subject, type State } from './domain.ts'
import { Modal } from './ui.tsx'
import { emptyChat, removeRows } from './manage.ts'
import { stepForChat } from './plan.ts'
export function Management({
  db,
  s,
  open,
  apply,
  blocked,
  home,
}: {
  db: State
  s: Subject
  open: (id: string) => void
  apply: (f: (d: State) => State) => boolean
  blocked: boolean
  home: () => void
}) {
  const [selected, select] = useState(''),
    [archived, show] = useState(false)
  const chats = db.chats.filter((c) => c.subject === s.id),
    c = chats.find((c) => c.id === selected),
    empty = chats.filter((c) => emptyChat(db, c))
  function edit(patch: Partial<Chat>) {
    if (c && apply((d) => ({ ...d, chats: d.chats.map((v) => (v.id === c.id ? { ...v, ...patch } : v)) })))
      select('')
  }
  function remove(ids?: string[]) {
    if (apply((d) => removeRows(d, s.id, ids))) {
      select('')
      if (!ids) home()
    }
  }
  return (
    <>
      <div className="row">
        <button className="link" onClick={() => show(!archived)}>
          {archived ? 'Все активные' : `Архив занятий · ${chats.filter((c) => c.archived).length}`}
        </button>
        {!!empty.length && (
          <button
            className="link"
            disabled={blocked}
            onClick={() => {
              if (confirm(`Удалить пустые чаты (${empty.length})? Записи времени сохранятся.`))
                remove(empty.map((c) => c.id))
            }}
          >
            Очистить пустые · {empty.length}
          </button>
        )}
        <div className="flex" />
        <button className="icon" title="Управление предметом" onClick={() => select('subject')}>
          <MoreHorizontal />
        </button>
      </div>
      {chats
        .filter((c) => !!c.archived === archived)
        .map((c) => (
          <div className="row" key={c.id}>
            <button className="listitem flex" onClick={() => open(c.id)}>
              <div className="flex left clip">
                <b>{c.title}</b>
                <small>
                  {dateText(c.date)} ·{' '}
                  {c.outcome === undefined
                    ? 'Не завершено'
                    : c.interview
                      ? c.interview.report
                        ? 'Разбор готов'
                        : 'Самопроверка'
                      : outcomes[c.outcome]}{' '}
                  {c.summary ? ' · ' + c.summary : ''}
                </small>
              </div>
            </button>
            <button className="icon" title="Управление чатом" onClick={() => select(c.id)}>
              <MoreHorizontal />
            </button>
          </div>
        ))}
      {selected && (
        <Modal title={c ? 'Управление чатом' : 'Управление предметом'} close={() => select('')}>
          <div className="stack">
            {blocked && <small>Останови таймер и дождись ответа преподавателя.</small>}
            {c ? (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    const title = String(new FormData(e.currentTarget).get('name')).trim()
                    if (title) edit({ title, stepId: stepForChat(s, c)?.id })
                  }}
                >
                  <label>
                    Название чата
                    <input name="name" defaultValue={c.title} required maxLength={160} />
                  </label>
                  <button className="primary" disabled={blocked}>
                    Переименовать
                  </button>
                </form>
                <button
                  className="outline"
                  disabled={blocked}
                  onClick={() => edit({ archived: !c.archived })}
                >
                  {c.archived ? 'Вернуть из архива' : 'В архив'}
                </button>
                <button
                  className="danger"
                  disabled={blocked}
                  onClick={() => {
                    if (
                      confirm(
                        'Удалить чат и назначенные из него повторы? Время, конспекты и зачёт темы сохранятся.',
                      )
                    )
                      remove([c.id])
                  }}
                >
                  Удалить чат
                </button>
              </>
            ) : (
              <>
                <b>{s.name}</b>
                <small>
                  В архиве сохраняются история и время. Предмет не появляется в рекомендациях и новых обзорах.
                </small>
                <button
                  className="outline"
                  disabled={blocked}
                  onClick={() => {
                    if (
                      apply((d) => ({
                        ...d,
                        subjects: d.subjects.map((v) =>
                          v.id === s.id ? { ...v, archived: !s.archived } : v,
                        ),
                      }))
                    )
                      home()
                  }}
                >
                  {s.archived ? 'Вернуть из архива' : 'Архивировать предмет'}
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (
                      new FormData(e.currentTarget).get('name') === s.name &&
                      confirm(
                        'Удалить предмет из профиля со всеми чатами, записями времени, повторами и планом?',
                      )
                    )
                      remove()
                  }}
                >
                  <label>
                    Для удаления введи «{s.name}»<input name="name" required autoComplete="off" />
                  </label>
                  <small>Экспортированные файлы, старые обзоры и резервные копии останутся.</small>
                  <button className="danger" disabled={blocked}>
                    Удалить предмет
                  </button>
                </form>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
