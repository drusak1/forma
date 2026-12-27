import { useState } from 'react'
import type { Edit } from './journal.ts'
import { action, type Reply } from './platform.ts'
import { Modal } from './ui.tsx'
export function NoteReview({ id, apply, diary }: { id: string; apply: Edit; diary?: boolean }) {
  return <Compare key={id} id={id} apply={apply} diary={diary} />
}
function Compare({ id, apply, diary }: { id: string; apply: Edit; diary?: boolean }) {
  const [view, show] = useState<Reply['review']>(),
    [keys, choose] = useState<string[]>([]),
    [message, say] = useState(''),
    [busy, wait] = useState(false)
  async function check() {
    wait(true)
    say('')
    choose([])
    const r = await action('note-review', { id })
    wait(false)
    show(r.review)
    say(r.error || '')
  }
  return (
    <div>
      <button className="link" disabled={busy} onClick={check}>
        {busy ? 'Сверяю…' : diary ? 'Сверить текст с Obsidian' : 'Сверить план с Obsidian'}
      </button>
      {message && <small role="status">{message}</small>}
      {view && (
        <Modal title="Правки в Obsidian" close={() => show(undefined)}>
          <div className="stack">
            <small>{view.file}</small>
            <p>
              Отметь поля, которые хочешь перенести в Forma. Для остальных останется текст с Mac. Файл в
              Obsidian обновится по этому выбору, исходник сохранится локально.
            </p>
            {view.diff.map((d) => (
              <section className="stack" key={d.key}>
                <b>
                  {d.label}
                  {d.both ? ' · изменено в обоих местах' : ''}
                </b>
                <small>На Mac</small>
                <p className="review-text">{d.local || 'Пусто'}</p>
                <small>В Obsidian</small>
                <p className="review-text">{d.external || 'Пусто'}</p>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={keys.includes(d.key)}
                    onChange={(e) =>
                      choose(e.target.checked ? [...keys, d.key] : keys.filter((x) => x !== d.key))
                    }
                  />
                  Взять из Obsidian: {d.label}
                </label>
              </section>
            ))}
            <div className="row">
              <button
                className="primary"
                disabled={!keys.length}
                onClick={() => {
                  const review: { ticket: string; keys: string[]; written?: boolean } = {
                    ticket: view.ticket,
                    keys,
                  }
                  const ok = apply((d) => d, { review })
                  show(undefined)
                  say(
                    !ok
                      ? 'Версии изменились или нет доступа. Сверь заново.'
                      : review.written
                        ? 'Правки сохранены на Mac и в Obsidian.'
                        : 'На Mac сохранено. Файл не перезаписан — проверь внешние изменения.',
                  )
                }}
              >
                Подтвердить и обновить файл
              </button>
              <button className="link" onClick={() => show(undefined)}>
                Отмена
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
