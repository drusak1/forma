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
export function BackupHistory({ blocked }: { blocked: boolean }) {
  const [history, set] = useState<Reply>({}),
    [error, fail] = useState('')
  useEffect(() => {
    void action('backup', { op: 'history' }).then(set)
  }, [])
  async function restore(at: number, key?: string) {
    if (
      !confirm(
        'Заменить профиль версией от ' +
          new Date(at).toLocaleString('ru-RU') +
          '? Текущий останется для отмены. Папка Obsidian отключится, файлы не изменятся.',
      )
    )
      return
    const r = await action('backup', { op: key ? 'recover' : 'undo', at, key })
    if (r.error) fail(r.error)
  }
  return (
    <details>
      <summary>Резервные копии на этом Mac</summary>
      <small>
        До 10 версий · раз в сутки при сохранении и перед удалением. Восстановление переключит Forma на
        локальное хранение.
      </small>
      {history.undo && (
        <button className="link" disabled={blocked} onClick={() => restore(history.undo!)}>
          Отменить восстановление
        </button>
      )}
      {history.versions?.map((v) => (
        <div className="row" key={v.key}>
          <div className="flex">
            {new Date(v.at).toLocaleString('ru-RU')}
            <small>
              {v.subjects.join(' · ')} · чатов: {v.chats}
            </small>
          </div>
          <button className="link" disabled={blocked} onClick={() => restore(v.at, v.key)}>
            Восстановить
          </button>
        </div>
      ))}
      {error && <small role="alert">{error}</small>}
    </details>
  )
}
