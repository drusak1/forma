import { useState, useEffect } from 'react'
import { RefreshCw } from 'lucide-react'
import { action, type Reply } from './platform.ts'
export function VaultProfile({ blocked, folder }: { blocked: boolean; folder: string }) {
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
    <section className="profile-block">
      <h3>Рабочая папка</h3>
      <div className="profile-path">{folder}</div>
      {result.error && <div role="alert">{result.error}</div>}
      <div className="profile-block info-panel">
        <b role="status" className={b?.enabled ? 'profile-good' : ''}>
          {busy
            ? 'Проверяю папку…'
            : b?.enabled
              ? 'Автосохранение включено'
              : b
                ? 'Автосохранение остановлено'
                : 'Не удалось проверить папку'}
        </b>
        {b?.at !== undefined && <p>Копия в папке: {new Date(b.at).toLocaleString('ru-RU')}</p>}
        {b && !b.enabled && (
          <small>Проверь подключение через «Сменить папку». Данные на Mac сохраняются.</small>
        )}
        {b?.degraded && (
          <small role="alert">Один из файлов копии недоступен. Проверь содержимое папки.</small>
        )}
        <div className="row">
          {b?.enabled && (
            <button className="primary" disabled={busy} onClick={() => run('enable')}>
              Сохранить сейчас
            </button>
          )}
          <button className="outline" disabled={busy} onClick={() => run('status')}>
            <RefreshCw /> Проверить копию
          </button>
        </div>
        <small>Здесь проверяется файл на Mac, а не отправка изменений в Git.</small>
      </div>
      <details>
        <summary>Что сохраняется в папке</summary>
        <p>
          Предметы, чаты, конспекты, планы, дневник, повторения и время. Входы в ChatGPT и Oura и демо-профиль
          не переносятся. Файлы в папке не зашифрованы.
        </p>
        {b?.at !== undefined && (
          <div className="vault-preview">
            <b>
              {b.source} · предметов: {b.subjects?.length} · чатов: {b.chats} · записей времени: {b.entries}
            </b>
            <small>{b.subjects?.join(' · ')}</small>
          </div>
        )}
      </details>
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
function Transfer({ blocked }: { blocked: boolean }) {
  const [busy, wait] = useState(false),
    [message, show] = useState('')
  async function run(op: 'create' | 'restore') {
    if (busy || blocked) return
    wait(true)
    show('')
    const r = await action('transfer', { op })
    show(r.error || r.value || '')
    wait(false)
  }
  return (
    <div className="profile-block">
      <h3>Перенос на другой Mac</h3>
      <p>
        Профиль, дневник, PDF, файлы домашки, материалы уроков и подключённые учебные заметки. Папка не
        зашифрована. Храни её на защищённом диске вне Git.
      </p>
      <div className="row">
        <button disabled={busy || blocked} className="outline" onClick={() => run('create')}>
          Создать копию с файлами
        </button>
        <button disabled={busy || blocked} className="link" onClick={() => run('restore')}>
          Открыть копию на новом Mac
        </button>
      </div>
      <small>
        На новом Mac выбери «Пока только на Mac» и открой копию до добавления своих данных. Входы и
        подключения настрой заново.
      </small>
      {(busy || message) && (
        <p role="status">{busy ? 'Проверяю и копирую файлы. Не закрывай Forma…' : message}</p>
      )}
    </div>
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
    <section className="profile-block">
      <Transfer blocked={blocked} />
      <h3>Версии на этом Mac</h3>
      <small>
        До 10 версий · раз в сутки при сохранении и перед удалением. Восстановление переключит Forma на
        локальное хранение. PDF из сохранённых версий могут оставаться на диске после удаления карточки.
      </small>
      {history.error && <div role="alert">{history.error}</div>}
      {history.versions?.length === 0 && <p>Здесь появятся копии после сохранения профиля.</p>}
      {blocked && <small>Для восстановления останови таймер и дождись завершения запросов.</small>}
      {history.undo && (
        <button className="link" disabled={blocked} onClick={() => restore(history.undo!)}>
          Отменить восстановление
        </button>
      )}
      {history.versions?.map((v) => (
        <div className="row version-row" key={v.key}>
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
    </section>
  )
}
