import { useEffect, useState } from 'react'
import { FolderOpen, CloudDownload, FileText, RefreshCw, X, BookOpen } from 'lucide-react'
import { action, type Sources } from './platform.ts'
import type { Subject } from './domain.ts'
const date = (at: number) => new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
const labels = (v: Sources) =>
  [
    v.folder && `${v.folder} · заметок: ${v.count ?? 0}`,
    v.at && `${v.file || 'Google Drive'} · ${date(v.at)}`,
  ]
    .filter(Boolean)
    .join('   /   ')
export function MaterialStatus({ subject, edit }: { subject: Subject; edit: () => void }) {
  const [info, set] = useState<Sources>()
  useEffect(() => {
    let live = true
    function show() {
      void action('materials', { op: 'status', id: subject.id }).then((r) => {
        if (live) set(r.sources)
      })
    }
    show()
    const handle = setInterval(show, 60000)
    window.addEventListener('focus', show)
    return () => {
      live = false
      clearInterval(handle)
      window.removeEventListener('focus', show)
    }
  }, [subject])
  return info && labels(info) ? (
    <button className="row source-status" onClick={edit}>
      <BookOpen />
      Материалы: {labels(info)}
      {(info.error || info.folderError) && ' · Проверь доступ'}
    </button>
  ) : null
}
export function useMaterials(id: string, enabled: boolean, editing: boolean) {
  const [busy, wait] = useState(enabled && editing),
    [error, warn] = useState(''),
    [info, set] = useState<Sources>({}),
    [folder, setFolder] = useState(''),
    [file, setFile] = useState(''),
    [link, setLink] = useState(''),
    [dirty, change] = useState(false),
    [failed, block] = useState(false)
  function load(v: Sources) {
    set(v)
    setLink(v.link || '')
    setFile(v.file ? 'keep' : '')
    setFolder(v.folder ? 'keep' : '')
    change(false)
  }
  useEffect(() => {
    if (enabled && editing)
      void action('materials', { id, op: 'status' }).then((r) => {
        if (r.sources) load(r.sources)
        else {
          warn(r.error || 'Не удалось открыть источники.')
          block(true)
        }
        wait(false)
      })
  }, [id, enabled, editing])
  async function pick(op: 'file' | 'folder') {
    wait(true)
    warn('')
    const r = await action('materials', { op, id })
    wait(false)
    if (r.error) warn(r.error)
    const p = r.picked
    if (!p) return
    change(true)
    if (op === 'folder') {
      setFolder(p.ticket)
      set({ ...info, folder: p.label, count: p.count, skipped: p.skipped, folderError: undefined })
    } else {
      setLink('')
      setFile(p.ticket)
      set({ ...info, file: p.label, link: '', length: p.length, at: undefined, error: undefined })
    }
  }
  async function commit() {
    if (busy) return false
    if (!enabled || !dirty) return true
    if (failed) return false
    wait(true)
    warn('')
    const r = await action('materials', { id, op: 'save', file, folder, link })
    wait(false)
    if (!r.sources) {
      warn(r.error || 'Не удалось сохранить источники')
      return false
    }
    load(r.sources)
    return true
  }
  async function refresh() {
    wait(true)
    warn('')
    const r = await action('materials', { id, op: 'save', file, folder, link, force: true })
    wait(false)
    if (r.sources) load(r.sources)
    else warn(r.error || 'Ошибка обновления')
  }
  return {
    info,
    busy,
    failed,
    error,
    pick,
    link,
    dirty,
    commit,
    refresh,
    removeFolder() {
      setFolder('')
      set({ ...info, folder: undefined, folderError: undefined })
      change(true)
      warn('')
    },
    typeLink(v: string) {
      setLink(v)
      setFile('')
      set({ ...info, file: undefined, error: undefined, at: undefined })
      change(true)
      warn('')
    },
  }
}
export function MaterialFields({ state: m }: { state: ReturnType<typeof useMaterials> }) {
  const v = m.info
  return (
    <fieldset disabled={m.busy || m.failed} className="source-fields">
      <legend>Материалы предмета</legend>
      <div className="row">
        <button type="button" className="outline" onClick={() => m.pick('folder')}>
          <FolderOpen />
          {v.folder ? 'Сменить папку' : 'Выбрать папку Obsidian'}
        </button>
        {v.folder && (
          <button type="button" className="icon" title="Отключить папку" onClick={m.removeFolder}>
            <X />
          </button>
        )}
      </div>
      <small>
        {v.folder
          ? `${v.folder} · заметок: ${v.count}${v.skipped ? ` · пропущено: ${v.skipped}` : ''}`
          : 'Чтение .md и .txt во вложенных папках перед запросом.'}
      </small>
      {v.folderError && <span role="alert">{v.folderError}</span>}
      <label>
        Документ · раз в 7 дней
        {!v.file && (
          <input
            type="url"
            maxLength={1500}
            placeholder="Ссылка Google Docs или Drive"
            value={m.link}
            onChange={(e) => m.typeLink(e.target.value)}
          />
        )}
      </label>
      <div className="row">
        <button type="button" className="outline" onClick={() => m.pick('file')}>
          <FileText />
          {v.file || 'Выбрать файл на Mac'}
        </button>
        {(v.file || m.link) && (
          <button type="button" title="Отключить документ" className="icon" onClick={() => m.typeLink('')}>
            <X />
          </button>
        )}
        {v.at && !m.dirty && (
          <button type="button" className="icon" title="Обновить сейчас" onClick={m.refresh}>
            <RefreshCw />
          </button>
        )}
      </div>
      {v.at ? (
        <small>
          <CloudDownload /> Проверено {date(v.at)} · {v.length} знаков · дальше {date(v.at + 7 * 86400000)}
        </small>
      ) : (
        <small>
          Ссылка должна открываться без входа. Для закрытого документа выбери локальную копию .docx, .doc,
          .txt или .md.
        </small>
      )}
      {v.error && <span role="alert">{v.error} Используется последняя копия.</span>}
      <small>
        Источники подключаются на этом Mac. При запросах фрагменты передаются в OpenAI. Файлы не изменяются.
      </small>
      {m.error && <span role="alert">{m.error}</span>}
    </fieldset>
  )
}
