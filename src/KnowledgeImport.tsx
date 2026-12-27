import { useState } from 'react'
import { action, desktop } from './platform.ts'
import { local, type State } from './domain.ts'
import type { Edit } from './journal.ts'
import { Modal } from './ui.tsx'
import { acceptPackets, previewPackets, type Inbox } from './knowledgeImport.ts'
export function KnowledgeImport({ db, apply }: { db: State; apply: Edit }) {
  const [inbox, set] = useState<Inbox>(),
    [keys, select] = useState(new Set<string>()),
    [busy, wait] = useState(false),
    [message, notify] = useState('')
  if (!desktop) return null
  const preview = inbox && previewPackets(db, inbox)
  async function scan(commit = false) {
    if (busy) return
    wait(true)
    notify('')
    try {
      const r = await action('knowledge-inbox')
      if (!r.inbox) {
        notify(r.error || 'Не удалось проверить входящие.')
        return
      }
      const fresh = r.inbox
      if (commit) {
        let changed = false
        const ok = apply((d) => {
          const next = acceptPackets(d, fresh, keys, local(Date.now()))
          changed = next !== d
          return next
        })
        if (!ok) {
          notify('Не удалось сохранить. Повтори попытку.')
          return
        }
        if (changed) {
          notify(`Добавлено: ${keys.size}. Для активных предметов повторение доступно с завтрашнего дня.`)
          set(undefined)
          select(new Set())
          return
        }
        notify('Файлы или предметы изменились. Проверь обновлённый список.')
      }
      set(fresh)
      select(new Set())
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <button className="outline" disabled={busy} onClick={() => scan()}>
        Входящие из Obsidian
      </button>
      {!preview && message && <small role="status">{message}</small>}
      {preview && (
        <Modal
          title="Входящие из Obsidian"
          close={() => {
            if (!busy) {
              set(undefined)
              notify('')
            }
          }}
        >
          <div className="jr stack">
            <small>
              Знания/Входящие · Новых: {preview.rows.length} · Повторы: {preview.duplicates}. Файлы не
              изменяются. Цитаты из внешнего источника проверь сам.
            </small>
            {message && <p role="status">{message}</p>}
            {preview.issues.map((v, i) => (
              <p key={i}>{v}</p>
            ))}
            {!preview.rows.length && <p>Новых понятий нет.</p>}
            {preview.rows.map((row) => (
              <div key={row.key} className="jr-line stack">
                <small>
                  {row.owner} · {row.section} · {row.file}
                </small>
                <label className="row">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={keys.has(row.key)}
                    onChange={(e) => {
                      const chosen = new Set(keys)
                      if (e.target.checked) chosen.add(row.key)
                      else chosen.delete(row.key)
                      select(chosen)
                    }}
                  />
                  {row.term}
                </label>
                <p className="jr-answer">{row.definition}</p>
                <small>
                  {row.source} · «{row.quote}»
                </small>
              </div>
            ))}
            <div className="row">
              <button disabled={busy || !keys.size} className="primary" onClick={() => scan(true)}>
                В базу и повторение · {keys.size}
              </button>
              <button className="outline" disabled={busy} onClick={() => scan()}>
                Перечитать
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
