import { useEffect, useState } from 'react'
import { action, type PageAttachment, type Sources } from './platform.ts'
import { Modal } from './ui.tsx'
type Choice = { book: string; page: number }
export function BookPage({
  subject,
  chat,
  initial,
  close,
  attach,
}: {
  subject: string
  chat: string
  initial: Choice
  close: () => void
  attach?: (value: PageAttachment) => void
}) {
  const [books, setBooks] = useState<Sources['books']>(),
    [id, select] = useState(initial.book),
    [page, setPage] = useState(initial.page),
    [error, warn] = useState(''),
    [shot, setShot] = useState<{ image: string; checksum: string; key: string }>()
  const book = books?.find((x) => x.id === id),
    key = id + ':' + page
  useEffect(() => {
    let stale = false
    void action('materials', { op: 'status', id: subject }).then((r) => {
      if (!stale) {
        setBooks(r.sources?.books || [])
        select((current) => current || r.sources?.books?.[0]?.id || '')
      }
    })
    return () => {
      stale = true
    }
  }, [subject])
  const valid = book && page >= 1 && page <= book.pages && Number.isInteger(page)
  useEffect(() => {
    if (!valid) return
    let stale = false
    warn('')
    setShot(undefined)
    const handle = setTimeout(
      () =>
        void action('materials', { op: 'page', id: subject, book: id, page }).then((r) => {
          if (stale) return
          if (r.preview) setShot({ ...r.preview, key })
          else warn('Не удалось показать страницу. Если книга изменилась, подключи её заново.')
        }),
      300,
    )
    return () => {
      clearTimeout(handle)
      stale = true
    }
  }, [valid, key, id, page, subject])
  return (
    <Modal title="Страница учебника" close={close}>
      {!books ? (
        <p>Загружаю список…</p>
      ) : !books.length ? (
        <p>Добавь PDF в настройках предмета → Материалы → Подключить учебник PDF.</p>
      ) : (
        <div className="stack book-page">
          <label>
            Учебник
            <select
              value={id}
              onChange={(e) => {
                select(e.target.value)
                setPage(1)
              }}
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <label>
              Страница PDF{' '}
              <input
                type="number"
                min={1}
                max={book?.pages}
                value={page || ''}
                onChange={(e) => setPage(+e.target.value)}
              />
            </label>{' '}
            из {book?.pages}
          </div>
          {attach && (
            <>
              <small>
                Предпросмотр локальный. Только после отправки вопроса OpenAI получит изображение этой
                страницы. Стоимость изображения не входит в оценку текста.
              </small>
              <button
                className="primary"
                disabled={!valid || shot?.key !== key}
                onClick={() => {
                  if (valid && shot?.key === key) {
                    attach({ chat, book: id, title: book.name, page, checksum: shot.checksum })
                    close()
                  }
                }}
              >
                Приложить к следующему вопросу
              </button>
            </>
          )}
          {!valid ? (
            <p>Укажи номер существующей страницы.</p>
          ) : error ? (
            <p role="alert">{error}</p>
          ) : shot?.key === key ? (
            <img src={shot.image} alt={'Страница ' + page} />
          ) : (
            <p>Готовлю предпросмотр…</p>
          )}
        </div>
      )}
    </Modal>
  )
}
