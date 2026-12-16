import { useEffect, useState } from 'react'
import { FolderOpen, CloudDownload, FileText, RefreshCw, X, BookOpen } from 'lucide-react'
import { action, type Sources } from './platform.ts'
import type { Subject } from './domain.ts'
const date = (at: number) => new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
const labels = (v: Sources) =>
  [
    v.books?.length && `PDF: ${v.books.length}`,
    v.linked && 'Статьи уроков',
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
    const r = await action('materials', { id, op: 'save', file, folder, link, linked: info.linked })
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
    const r = await action('materials', {
      id,
      op: 'save',
      file,
      folder,
      link,
      linked: info.linked,
      force: true,
    })
    wait(false)
    if (r.sources) load(r.sources)
    else warn(r.error || 'Ошибка обновления')
  }
  async function book(op: 'pdf-add' | 'pdf-remove', book?: string) {
    wait(true)
    warn('')
    const result = await action('materials', { op, id, book })
    if (result.error) warn(result.error)
    if (result.sources) set((prev) => ({ ...prev, books: result.sources?.books }))
    wait(false)
  }
  return {
    book,
    editing,
    linkArticles(value: boolean) {
      set({ ...info, linked: value })
      change(true)
    },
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
      <label className="row">
        <input type="checkbox" checked={!!v.linked} onChange={(e) => m.linkArticles(e.target.checked)} />
        Использовать небольшие статьи темы, если файлы урока не настроены
      </label>
      {m.editing ? (
        <>
          {v.books?.map((b) => (
            <div key={b.id} className="row">
              <small>
                {b.name} · {b.pages} стр. · с текстом: {b.textPages}
              </small>
              <button
                type="button"
                title="Отключить учебник"
                className="icon"
                onClick={() => {
                  if (confirm('Убрать книгу из поиска? Оригинал останется на диске.'))
                    void m.book('pdf-remove', b.id)
                }}
              >
                <X />
              </button>
            </div>
          ))}
          <button type="button" className="outline" disabled={m.dirty} onClick={() => m.book('pdf-add')}>
            <BookOpen />
            Подключить учебник PDF
          </button>
          <small>
            {m.busy
              ? 'Обновляю материалы…'
              : m.dirty
                ? 'Сначала сохрани настройки источников.'
                : 'Поиск в книгах — только по выбору в чате. PDF подключаются и отключаются сразу. Индекс на этом Mac. При изменении PDF выбери его повторно. Для сканов без текста можно приложить страницу в чате.'}
          </small>
        </>
      ) : (
        <small>Учебник PDF можно подключить после создания предмета.</small>
      )}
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
          : 'Для планирования. В чат прикрепи конкретные файлы через «Материалы» рядом с темой.'}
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
      {!!v.history?.length && (
        <details>
          <summary>История проверок документа</summary>
          {v.history.map((x, i) => (
            <small key={i}>
              {new Date(x.at).toLocaleString('ru-RU')} · {x.result}
            </small>
          ))}
        </details>
      )}
      {v.error && <span role="alert">{v.error} Используется последняя копия.</span>}
      <small>
        Источники подключаются на этом Mac. При запросах фрагменты передаются в OpenAI. Файлы не изменяются.
      </small>
      {m.error && <span role="alert">{m.error}</span>}
    </fieldset>
  )
}
export function useReferences(
  chat: import('./domain.ts').Chat | undefined,
  page: (book: string, page: number) => void,
  open: (id: string, section: number) => void,
) {
  const [data, set] = useState<{ id: string; list: import('./platform.ts').Reply['references'] }>()
  useEffect(() => {
    let stale = false
    if (chat && !chat.fresh && chat.messages.length)
      void action('materials', { op: 'references', id: chat.subject, chat: chat.id }).then((r) => {
        if (!stale) set({ id: chat.id, list: r.references })
      })
    return () => {
      stale = true
    }
  }, [chat?.id, chat?.messages.length])
  return (turn: number) => {
    if (!chat || chat.id !== data?.id) return null
    const record = data.list?.find((t) => t.turn === turn)
    const rows = record?.rows
    if (!rows?.length) return null
    const cited = rows.filter((x) => x.cited)
    return (
      <details className="references">
        <summary>
          Материалы ответа · передано {rows.length}
          {record?.tokens ? ` · ≈${record.tokens} ток. текста` : ''}
          {cited.length ? ` · ссылок ${cited.length}` : ''}
        </summary>
        {[...cited, ...rows.filter((x) => !x.cited)].map((x) => (
          <details key={x.ref}>
            <summary>
              [{x.ref}] {x.file} {x.page ? '· стр. PDF ' + x.page : ''} {x.cited ? '· упомянут' : ''}
            </summary>
            <p>{x.text}</p>
            {x.book && x.page ? (
              <button className="link" onClick={() => page(x.book!, x.page!)}>
                Открыть страницу PDF
              </button>
            ) : (
              !x.inline && (
                <button
                  className="link"
                  onClick={async () => {
                    const r = await action('materials', {
                      op: 'locate',
                      id: chat.subject,
                      chat: chat.id,
                      turn,
                      ref: x.ref,
                    })
                    if (r.error) alert(r.error)
                    if (r.articleLocation) open(r.articleLocation.article, r.articleLocation.section)
                  }}
                >
                  {x.article
                    ? 'Открыть материал урока'
                    : x.document
                      ? 'Открыть источник'
                      : x.page
                        ? 'Показать PDF в папке'
                        : 'Перейти к заметке'}
                </button>
              )
            )}
          </details>
        ))}
      </details>
    )
  }
}
