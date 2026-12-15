import { useState, useEffect } from 'react'
import { Database, RefreshCw } from 'lucide-react'
import { action, type Reply } from './platform.ts'
export function VaultProfile({ blocked }: { blocked: boolean }) {
  const [result, set] = useState<Reply>({}),
    [busy, wait] = useState(false)
  const b = result.backup,
    undo = b?.undo || result.undo
  async function run(op: string) {
    if (busy) return
    if (op === 'undo' && !confirm('Вернуть предыдущий профиль с этого Mac? Автокопирование будет отключено.'))
      return
    wait(true)
    const res = await action('backup', { op, key: b?.key, at: undo })
    if (!res.restored) {
      set(res)
      wait(false)
    }
  }
  useEffect(() => {
    void run('status')
  }, [])
  return (
    <section className="vault-card">
      <header className="row">
        <Database size={17} />
        <h3>Данные в папке</h3>
        <button className="icon" title="Проверить копию" disabled={busy} onClick={() => run('status')}>
          <RefreshCw />
        </button>
      </header>
      <small>
        Предметы, чаты, конспекты, планы, повторения и время. Файлы в папке не зашифрованы. Вход ChatGPT и
        демо не переносятся. Для переноса достаточно Forma.sqlite или Forma.json.
      </small>
      {result.error && <div role="alert">{result.error}</div>}
      {b && (
        <>
          {b.at !== undefined && (
            <div className="vault-preview">
              <b>
                {b.source} · {new Date(b.at).toLocaleString('ru-RU')}
              </b>
              <span>
                Предметов: {b.subjects?.length} · Чатов: {b.chats} · Записей времени: {b.entries}
              </span>
              <small>{b.subjects?.join(' · ')}</small>
            </div>
          )}
          {b.enabled ? (
            <>
              <small>Профиль и конспекты сохраняются автоматически.</small>
              <button className="outline" disabled={busy} onClick={() => run('enable')}>
                Сохранить сейчас
              </button>
            </>
          ) : (
            <small>Запись остановлена. Проверь папку через «Сменить папку».</small>
          )}
        </>
      )}
      {undo && (
        <button className="link" disabled={busy || blocked} onClick={() => run('undo')}>
          Вернуть профиль до восстановления · {new Date(undo).toLocaleString('ru-RU')}
        </button>
      )}
      {blocked && (!b?.empty || undo) && (
        <small>Чтобы восстановить профиль, поставь таймер на паузу и дождись ответа преподавателя.</small>
      )}
    </section>
  )
}
