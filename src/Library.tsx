import { HtmlNote } from './HtmlNote.tsx'
import { useState, useEffect } from 'react'
import { BookOpen, ExternalLink, FileText } from 'lucide-react'
import type { Subject } from './domain.ts'
import { action, type ShelfItem } from './platform.ts'

export function Library({
  subject,
  compact = false,
  options,
}: {
  subject: Subject
  compact?: boolean
  options: Pick<
    React.ComponentProps<typeof HtmlNote>,
    'archive' | 'model' | 'generationName' | 'blocked' | 'settings'
  >
}) {
  const [revision, revise] = useState<{ title: string; source: string }>()
  const [items, setItems] = useState<ShelfItem[]>([]),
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
  const limit = compact ? 2 : 4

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
        <small>Здесь появятся HTML-конспекты и сохранённые итоги с заметками. Открываются в браузере.</small>
      )}
      {items.slice(0, all ? items.length : limit).map((item) => {
        const interactive = item.kind === 'lesson'
        return (
          <div className="reading-item" key={item.id}>
            <button
              className="listitem"
              key={item.id}
              disabled={item.unavailable}
              title="Открыть в браузере"
              onClick={async () => {
                const result = await action('reading-open', { subject: subject.id, id: item.id })
                setError(result.error || '')
              }}
            >
              {interactive ? <BookOpen /> : <FileText />}
              <div className="flex left">
                <b>{item.title}</b>
                <small>
                  {interactive ? 'Интерактивный' : 'Итог занятия'} ·{' '}
                  {new Date(item.at).toLocaleDateString('ru-RU', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                  {item.unavailable ? ' · Файл недоступен' : ''}
                </small>
              </div>
              <ExternalLink />
            </button>
            <button
              className="link"
              disabled={item.unavailable || options.blocked}
              onClick={async () => {
                const result = await action('reading-source', { subject: subject.id, id: item.id })
                if (result.value) revise({ title: item.title, source: result.value })
                else setError(result.error || 'Нет исходника')
              }}
            >
              Доработать с ИИ
            </button>
          </div>
        )
      })}
      {revision && (
        <HtmlNote
          {...options}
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
