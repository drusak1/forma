import { chapterIndex } from './connections.ts'
import { HtmlNote } from './HtmlNote.tsx'
import { useState, useEffect, useMemo } from 'react'
import { BookOpen, ExternalLink, FileText, MoreHorizontal } from 'lucide-react'
import type { Reading, Subject, Chat } from './domain.ts'
import { action, type ShelfItem } from './platform.ts'
import { Modal } from './ui.tsx'
import { reviseReading } from './readings.ts'

export function Library({
  subject,
  chats,
  compact = false,
  options,
  change,
}: {
  subject: Subject
  chats: Chat[]
  compact?: boolean
  change: (r: Reading) => boolean
  options: Pick<
    React.ComponentProps<typeof HtmlNote>,
    'model' | 'generationName' | 'blocked' | 'settings'
  > & { archive: (title: string, body: string, id?: string) => string }
}) {
  const [revision, revise] = useState<{ title: string; source: string; id?: string; chat?: Chat }>(),
    [selected, select] = useState(''),
    [items, setItems] = useState<ShelfItem[]>([]),
    [error, setError] = useState(''),
    [all, expand] = useState(false),
    [attempt, retry] = useState(0)
  useEffect(() => {
    let stale = false
    action('readings', { subject: subject.id }).then((result) => {
      if (stale) return
      setItems(result.items || [])
      setError(result.error || '')
    })
    return () => {
      stale = true
    }
  }, [subject.id, subject.readings, attempt])
  const chapters = useMemo(() => chapterIndex(subject), [subject])
  const limit = compact ? 2 : 4,
    records = subject.readings || [],
    active = records.find((r) => r.id === selected),
    trash = records.filter((r) => r.trashed)
  const get = (id: string) => records.find((r) => r.id === id)
  function update(r: Reading) {
    if (change(r)) select('')
  }
  async function open(id: string, task = 'reading-open', section?: number) {
    const result = await action(task, { subject: subject.id, id, section })
    setError(result.error || '')
    if (task === 'reading-source' && result.value) {
      const r = get(id)
      revise({
        title: items.find((x) => x.id === id)!.title,
        source: result.value,
        chat: chats.find(
          (c) => c.id === r?.chatId && c.subject === subject.id && !c.interview && !c.archived,
        ),
        id: r?.kind === 'lesson' ? id : undefined,
      })
    }
  }
  return (
    <section className={compact ? 'library compact' : 'library card'} aria-label="Библиотека конспектов">
      <header>
        <h2>Конспекты{items.length > 0 && ` · ${items.length}`}</h2>
        {items.length > limit && (
          <button className="link" onClick={() => expand(!all)}>
            {all ? 'Свернуть' : 'Все конспекты'}
          </button>
        )}
      </header>
      {!items.length && !error && (
        <small>Здесь появятся интерактивные главы и итоги занятий. Открываются в браузере.</small>
      )}
      {(['lesson', 'summary'] as const).map((kind) => {
        const rows = items
          .filter((x) => x.kind === kind)
          .sort((a, b) => Number(!!get(b.id)?.pinned) - Number(!!get(a.id)?.pinned))
        return (
          !!rows.length && (
            <div key={kind}>
              <small className="shelf-label">
                {kind === 'lesson' ? 'Учебные материалы' : 'Итоги занятий'} · {rows.length}
              </small>
              {rows.slice(0, all ? rows.length : limit).map((item) => {
                const links =
                  kind === 'lesson'
                    ? chapters
                        .fromReading(item.id)
                        .filter((l) => items.some((x) => x.id === l.id && !x.unavailable))
                    : []
                const r = get(item.id),
                  step = subject.steps?.find((t) => t.id === r?.stepId)
                return (
                  <div key={item.id} className="reading-item">
                    <div className="row">
                      <button
                        className="listitem"
                        disabled={item.unavailable}
                        title="Открыть в браузере"
                        onClick={() => open(item.id)}
                      >
                        {kind === 'lesson' ? <BookOpen /> : <FileText />}
                        <div className="flex left">
                          <b>
                            {r?.pinned ? '★ ' : ''}
                            {item.title}
                          </b>
                          <small>
                            {kind === 'lesson' ? 'Интерактивный' : 'Итог занятия'} ·{' '}
                            {new Date(item.at).toLocaleDateString('ru-RU')}
                            {step && ` · ${step.short || step.title}`}
                            {item.unavailable && ' · Файл недоступен'}
                          </small>
                        </div>
                        <ExternalLink />
                      </button>
                      {r && (
                        <button
                          className="icon"
                          title="Управление конспектом"
                          onClick={() => select(item.id)}
                        >
                          <MoreHorizontal />
                        </button>
                      )}
                    </div>
                    <button
                      className="link"
                      disabled={item.unavailable || options.blocked}
                      onClick={() => open(item.id, 'reading-source')}
                    >
                      Доработать с ИИ
                    </button>
                    <button
                      className="link"
                      disabled={item.unavailable}
                      onClick={() => open(item.id, 'reading-show')}
                    >
                      В Finder
                    </button>
                    {!!links.length && (
                      <details className="reading-connections">
                        <summary>Связанные главы · {links.length}</summary>
                        {links.map((link) => (
                          <button
                            key={link.id}
                            className="link"
                            onClick={() => open(link.id, 'reading-open', link.section)}
                          >
                            {link.title}
                            <small>{link.reason}</small>
                          </button>
                        ))}
                      </details>
                    )}
                  </div>
                )
              })}
            </div>
          )
        )
      })}
      {!!trash.length && (
        <details>
          <summary>Корзина · {trash.length}</summary>
          {trash.map((r) => (
            <div key={r.id} className="row">
              <span className="flex">{r.title}</span>
              <button className="link" onClick={() => update({ ...r, trashed: false })}>
                Вернуть
              </button>
            </div>
          ))}
        </details>
      )}
      {active && (
        <Modal title="Управление конспектом" close={() => select('')}>
          <div className="stack">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const title = String(new FormData(e.currentTarget).get('name')).trim()
                if (title) update(reviseReading(active, { title, body: active.body, at: Date.now() }))
              }}
            >
              <label>
                Название
                <input name="name" defaultValue={active.title} maxLength={300} required />
              </label>
              <button className="primary">Переименовать</button>
            </form>
            {!!subject.steps?.length && (
              <label>
                Тема графа
                <select
                  value={active.stepId || ''}
                  onChange={(e) => update({ ...active, stepId: e.target.value || undefined })}
                >
                  <option value="">Без привязки</option>
                  {subject.steps.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="outline" onClick={() => update({ ...active, pinned: !active.pinned })}>
              {active.pinned ? 'Открепить' : 'Закрепить'}
            </button>
            {!!active.versions?.length && (
              <div>
                <h3>История версий</h3>
                {active.versions.map((v, i) => (
                  <div className="row" key={i}>
                    <span className="flex">
                      {v.title}
                      <small>{new Date(v.at).toLocaleString('ru-RU')}</small>
                    </span>
                    <button
                      className="link"
                      onClick={() => update(reviseReading(active, { ...v, at: Date.now() }))}
                    >
                      Восстановить
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              className="danger"
              onClick={() => {
                if (confirm('Переместить конспект в Корзину Forma? Его можно вернуть.'))
                  update({ ...active, trashed: true })
              }}
            >
              В Корзину
            </button>
          </div>
        </Modal>
      )}
      {revision && (
        <HtmlNote
          {...options}
          archive={(title, body) => options.archive(title, body, revision.id)}
          chat={revision.chat}
          text={revision.source}
          subject={subject}
          revision={revision.title}
          close={() => revise(undefined)}
          settings={() => {
            revise(undefined)
            options.settings()
          }}
        />
      )}
      {error && (
        <small role="alert">
          {error}{' '}
          <button className="link" onClick={() => retry(attempt + 1)}>
            Проверить ещё раз
          </button>
        </small>
      )}
    </section>
  )
}
