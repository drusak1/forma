import { useState } from 'react'
import { FolderOpen, ArrowRight, RefreshCw, HardDrive } from 'lucide-react'
import { action, type Startup } from './platform.ts'
export function Workspace({ initial }: { initial: Startup }) {
  const [info, setInfo] = useState(initial),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function run(op: string) {
    if (busy) return
    if (
      op === 'open' &&
      !info.empty &&
      !info.same &&
      (info.local.length || info.localChats) &&
      !confirm(
        'Открыть профиль из папки вместо локального? Профили не объединяются. Предыдущий профиль останется на Mac для отката.',
      )
    )
      return
    wait(true)
    fail('')
    const r = await action('workspace', { op, key: info.key })
    if (r.restored) return
    if (r.startup) setInfo(r.startup)
    if (r.error) fail(r.error)
    wait(false)
  }
  const dir = info.dir,
    found = info.subjects
  return (
    <div className="storage-page">
      <section>
        <div className="storage-art">
          <div className="row">
            <img src="./mark.svg" alt="" />
            Forma
          </div>
        </div>
        <div className="storage-body">
          <h1>{dir ? 'Проверим папку' : 'Где хранить занятия?'}</h1>
          <p>
            Выбери отдельную папку <b>Forma</b> внутри хранилища Obsidian. Приложение запомнит её и при
            следующем запуске откроет автоматически.
          </p>
          {info.message && <p role="status">{info.message}</p>}
          {dir && (
            <div className="vault-preview">
              <b className="row">
                <FolderOpen />
                {dir}
              </b>
              {info.empty && (
                <span>Данных Forma пока нет. Создадим базу и сохраним здесь текущий профиль.</span>
              )}
              {found && (
                <>
                  <b>
                    {info.source} · {new Date(info.at!).toLocaleString('ru-RU')}
                  </b>
                  <span>
                    В папке: предметов — {found.length}, чатов — {info.chats}
                  </span>
                  {!!found.length && <small>{found.join(' · ')}</small>}
                </>
              )}
            </div>
          )}
          {!!(info.local.length || info.localChats) && (
            <p>
              На этом Mac: {info.local.join(' · ') || 'личный профиль'} · Чатов: {info.localChats}
            </p>
          )}
          {(error || info.error) && <div role="alert">{error || info.error}</div>}
          <div className="row storage-actions">
            {dir && !info.error && (
              <button className="primary" disabled={busy} onClick={() => run('open')}>
                {info.empty ? 'Использовать папку' : 'Открыть профиль'} <ArrowRight />
              </button>
            )}
            <button
              className={!dir || info.error ? 'primary' : 'outline'}
              disabled={busy}
              onClick={() => run('pick')}
            >
              <FolderOpen />
              {dir ? 'Другая папка' : 'Выбрать папку Obsidian'}
            </button>
            {info.error && (
              <button className="outline" disabled={busy} onClick={() => run('retry')}>
                <RefreshCw />
                Проверить ещё раз
              </button>
            )}
          </div>
          <small>
            В папке будут база SQLite, JSON, чаты и конспекты Markdown без шифрования. Данные входа ChatGPT
            останутся на Mac.
          </small>
          <button className="link" disabled={busy} onClick={() => run('local')}>
            <HardDrive />
            Пока только на Mac
          </button>
        </div>
      </section>
    </div>
  )
}
