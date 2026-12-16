import { useEffect, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { action, type VaultScan, type Reply } from './platform.ts'
import type { Subject } from './domain.ts'
import { Modal } from './ui.tsx'
import { suggestFiles, fileRoles, type FileRole } from './obsidian.ts'
import './obsidian.css'
export function ObsidianImport({ subject, settings }: { subject: Subject; settings: () => void }) {
  const [open, show] = useState(false)
  return (
    <>
      <button className="outline" onClick={() => show(true)}>
        <FolderOpen />
        Импорт из Obsidian
      </button>
      {open && (
        <Picker
          subject={subject}
          close={() => show(false)}
          settings={() => {
            show(false)
            settings()
          }}
        />
      )}
    </>
  )
}
type Row = ReturnType<typeof suggestFiles>[number]
const pageSize = 20
function Picker({ subject, close, settings }: { subject: Subject; close: () => void; settings: () => void }) {
  const { id, steps = [] } = subject
  const [connected, setConnected] = useState(''),
    [scan, setScan] = useState<VaultScan>(),
    [rows, setRows] = useState<Row[]>([]),
    [busy, wait] = useState(''),
    [error, warn] = useState(''),
    [query, search] = useState(''),
    [page, move] = useState(0),
    [filter, setFilter] = useState('all'),
    [result, done] = useState<Reply['vaultResult']>(),
    [preview, display] = useState<{ token: string; text: string }>()
  useEffect(() => {
    void action('materials', { id, op: 'status' }).then((r) => setConnected(r.sources?.folder || ''))
  }, [id])
  useEffect(
    () => () => {
      if (scan) void action('materials', { op: 'obsidian-forget', id, token: scan.token })
    },
    [scan, id],
  )
  const eligible = (r: Row) => r.step && !r.attached[r.step]
  const selected = rows.filter((r) => r.checked && eligible(r))
  const visible = rows.filter(
    (r) =>
      r.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'selected'
          ? r.checked
          : filter === 'missing'
            ? !r.step
            : Object.keys(r.attached).length > 0)),
  )
  const last = Math.max(0, Math.ceil(visible.length / pageSize) - 1),
    index = Math.min(page, last)
  function patch(row: Row, change: Partial<Row>) {
    setRows(rows.map((r) => (r === row ? { ...row, ...change } : r)))
  }
  async function pick(reuse: boolean) {
    if (selected.length && !confirm('Заменить текущий список? Несохранённый выбор будет сброшен.')) return
    warn('')
    wait('Читаю список файлов…')
    const reply = await action('materials', { id, op: 'obsidian-scan', connected: reuse })
    wait('')
    if (reply.error) warn(reply.error)
    if (!reply.vaultScan) return
    setScan(reply.vaultScan)
    setRows(suggestFiles(reply.vaultScan, steps))
    move(0)
    setFilter('all')
    search('')
    display(undefined)
  }
  async function read(row: Row) {
    if (preview?.token === row.token) return display(undefined)
    wait('Открываю файл…')
    warn('')
    display(undefined)
    const reply = await action('materials', {
      id,
      op: 'obsidian-preview',
      token: scan?.token,
      item: row.token,
    })
    wait('')
    if (reply.error) warn(`${row.name}: ${reply.error}`)
    else if (reply.value) display({ token: row.token, text: reply.value })
  }
  async function save() {
    wait('Проверяю файлы и прикрепляю к темам…')
    warn('')
    const reply = await action('materials', {
      id,
      op: 'obsidian-apply',
      token: scan?.token,
      items: selected.map(({ token, step, role }) => ({ token, step, role })),
    })
    wait('')
    if (!reply.vaultResult) warn(reply.error || 'Не удалось прикрепить материалы.')
    else done(reply.vaultResult)
  }
  const chooseAll = () => {
    const group = new Set(visible.filter(eligible))
    setRows(rows.map((r) => (group.has(r) ? { ...r, checked: true } : r)))
  }
  return (
    <Modal
      title="Импорт из Obsidian"
      close={() => {
        if (!busy) close()
      }}
    >
      <section className="vault-import">
        <b>{subject.name}</b>
        {!steps.length ? (
          <>
            <p>
              Сначала добавь темы в план. Чтобы составить его по заметкам, подключи папку в настройках
              предмета.
            </p>
            <button className="outline" onClick={settings}>
              Открыть настройки предмета
            </button>
          </>
        ) : result ? (
          <>
            <p role="status">
              Добавлено файлов: {result.added} · тем: {result.topics}. Уже прикреплено: {result.duplicates}.
            </p>
            <small>
              Проверить и открепить файл можно через «Материалы» рядом с темой. Оригиналы не изменены.
            </small>
            <button className="primary" onClick={close}>
              Готово
            </button>
          </>
        ) : (
          <>
            <small>
              Выбери папку предмета, а не весь vault. Forma прикрепит ссылки на этом Mac без копирования и
              записи в Obsidian. Папка для планирования не изменится.
            </small>
            <div className="row">
              <button className="outline" disabled={!!busy} onClick={() => pick(false)}>
                {scan ? 'Выбрать другую папку' : 'Выбрать папку с материалами'}
              </button>
              {connected && (
                <button className="link" disabled={!!busy} onClick={() => pick(true)}>
                  Из подключённой папки · {connected}
                </button>
              )}
            </div>
            {busy && <small role="status">{busy}</small>}
            {error && <div role="alert">{error}</div>}
            {scan && (
              <>
                <small>
                  {scan.folder} · найдено: {rows.length} · пропущено по размеру или доступу: {scan.skipped}.
                  MD/TXT до 1 МБ, текстовые PDF до 12 МБ и 24 страниц. Имена подсказывают тему и роль —
                  проверь перед сохранением.
                </small>
                {!!rows.length && (
                  <>
                    <div className="row">
                      <input
                        type="search"
                        className="flex"
                        aria-label="Поиск по папке"
                        placeholder="Файл или подпапка"
                        value={query}
                        onChange={(e) => {
                          search(e.target.value)
                          move(0)
                        }}
                      />
                      <select
                        aria-label="Фильтр материалов"
                        value={filter}
                        onChange={(e) => {
                          setFilter(e.target.value)
                          move(0)
                        }}
                      >
                        <option value="all">Все файлы</option>
                        <option value="missing">Без темы</option>
                        <option value="selected">Отмеченные</option>
                        <option value="attached">Уже прикреплены</option>
                      </select>
                    </div>
                    <div className="row">
                      <button
                        className="link"
                        disabled={!!busy || !visible.some(eligible)}
                        onClick={chooseAll}
                      >
                        Отметить с темой · {visible.filter(eligible).length}
                      </button>
                      <button
                        className="link"
                        disabled={!!busy || !selected.length}
                        onClick={() => setRows(rows.map((r) => ({ ...r, checked: false })))}
                      >
                        Снять все
                      </button>
                      <div className="flex" />
                      {last > 0 && (
                        <>
                          <button className="link" disabled={index === 0} onClick={() => move(index - 1)}>
                            Назад
                          </button>
                          <small>
                            {index + 1} / {last + 1}
                          </small>
                          <button className="link" disabled={index === last} onClick={() => move(index + 1)}>
                            Дальше
                          </button>
                        </>
                      )}
                    </div>
                    <fieldset disabled={!!busy} className="vault-list" key={index}>
                      {!visible.length && <p>Нет файлов по этому фильтру.</p>}
                      {visible.slice(index * pageSize, (index + 1) * pageSize).map((r) => (
                        <div key={r.token} className="vault-item">
                          <input
                            type="checkbox"
                            aria-label={'Добавить: ' + r.name}
                            disabled={!eligible(r)}
                            checked={r.checked}
                            onChange={(e) => patch(r, { checked: e.target.checked })}
                          />
                          <div>
                            {r.name}
                            <small>
                              {r.step && !!r.attached[r.step]
                                ? 'Уже в этой теме'
                                : Object.keys(r.attached).length
                                  ? 'Уже прикреплён к другой теме'
                                  : ''}
                            </small>
                            <button className="link" onClick={() => read(r)}>
                              {preview?.token === r.token ? 'Скрыть' : 'Предпросмотр'}
                            </button>
                          </div>
                          <select
                            aria-label={'Тема: ' + r.name}
                            value={r.step}
                            onChange={(e) => {
                              const step = e.target.value
                              patch(r, { step, checked: !!step && !r.attached[step] })
                            }}
                          >
                            <option value="">Выбери тему</option>
                            {steps.map((t) => (
                              <option value={t.id} key={t.id}>
                                {t.title} · {t.track}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label={'Роль: ' + r.name}
                            value={r.attached[r.step] || r.role}
                            disabled={!!r.attached[r.step]}
                            onChange={(e) => patch(r, { role: e.target.value as FileRole })}
                          >
                            {Object.entries(fileRoles).map(([v, name]) => (
                              <option key={v} value={v}>
                                {name}
                              </option>
                            ))}
                          </select>
                          {preview?.token === r.token && <pre>{preview.text}</pre>}
                        </div>
                      ))}
                    </fieldset>
                    <small>
                      В обычный запрос идёт только теория этой темы. Практика и решения — по запросу. До 16
                      файлов на тему и 100 за один импорт. Повторы не заменят старые роли.
                    </small>
                    <footer>
                      <button className="outline" disabled={!!busy} onClick={close}>
                        Отмена
                      </button>
                      <button
                        className="primary"
                        disabled={!!busy || !selected.length || selected.length > 100}
                        onClick={save}
                      >
                        Прикрепить · {selected.length}
                      </button>
                    </footer>
                  </>
                )}
              </>
            )}
          </>
        )}
      </section>
    </Modal>
  )
}
