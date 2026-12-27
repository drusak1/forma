import { useMemo, useState } from 'react'
import { BookOpen, Check, ChevronRight, FileText, Highlighter, Plus, Search } from 'lucide-react'
import type { State } from './domain.ts'
import {
  locationLabel,
  reviews,
  shelfRows,
  stage,
  stages,
  type ReaderTarget,
  type ArticleRow,
} from './articleShelf.ts'
import './articleShelf.css'
const kinds: Record<string, string> = {
  guide: 'Гайд',
  explain: 'Объяснение',
  key: 'Важное',
  source: 'Источник',
  answer: 'Ответ',
  question: 'Вопрос',
}
const tabs = ['Все', ...stages, 'Разборы'] as const
export function ArticleShelf({
  books = false,
  db,
  open,
  finish,
  demo,
}: {
  books?: boolean
  db: State
  open: (owner: string, target?: ReaderTarget) => void
  finish: (row: ArticleRow) => void
  demo: boolean
}) {
  const [tab, pick] = useState<(typeof tabs)[number]>('Все'),
    [expanded, expand] = useState(''),
    [filter, limit] = useState('all'),
    [query, search] = useState('')
  const data = useMemo(
    () =>
      shelfRows(db, books).map((row) => ({
        ...row,
        notes: reviews(row.article),
        status: stage(row.article),
      })),
    [books, db.subjects, db.looseArticles, db.readerBooks],
  )
  const term = query.trim().toLocaleLowerCase(),
    rows = data.flatMap((row) => {
      const { article: a, owner, notes } = row
      if (filter !== 'all' && (owner?.id || 'loose') !== filter) return []
      const matches = (...xs: (string | undefined)[]) => xs.join(' ').toLocaleLowerCase().includes(term)
      if (
        !term ||
        matches(a.title, a.authors, a.url, owner?.name, owner?.steps?.find((t) => t.id === a.stepId)?.title)
      )
        return [row]
      const found = notes.filter((x) => matches(x.title, x.quote, x.body))
      return found.length ? [{ ...row, notes: found }] : []
    })
  const counts = tabs.map((t) =>
    t === 'Все'
      ? rows.length
      : t === 'Разборы'
        ? rows.reduce((n, r) => n + r.notes.length, 0)
        : rows.filter((r) => r.status === t).length,
  )
  const add = () => {
    pick('Все')
    search('')
    const owner = db.subjects.find((s) => !s.archived && s.id === filter)
    if (!owner && filter !== 'loose') limit('all')
    open(owner?.id || '')
  }
  return (
    <section className="article-shelf">
      <header>
        <div>
          <h1>{books ? 'Библиотека книг' : 'Библиотека статей'}</h1>
          <p>{books ? 'Книги, учебники и разборы страниц' : 'PDF, тексты и разборы из всех предметов'}</p>
        </div>
        <button className="primary" disabled={demo} onClick={add}>
          <Plus />
          {books ? 'Добавить книгу' : 'Добавить статью'}
        </button>
      </header>
      <div className="shelf-filter">
        <label>
          <Search />
          <input
            type="search"
            aria-label="Поиск по библиотеке"
            placeholder="Название, автор, цитата или разбор"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Предмет в библиотеке" value={filter} onChange={(e) => limit(e.target.value)}>
          <option value="all">Все предметы</option>
          <option value="loose">Без предмета</option>
          {db.subjects
            .filter((s) => !s.archived || (books ? s.readerBooks : s.articles)?.length)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.archived ? ' · архив' : ''}
              </option>
            ))}
        </select>
      </div>
      <div className="shelf-tabs" role="group" aria-label="Разделы библиотеки">
        {tabs.map((t, i) => (
          <button key={t} aria-label={t} aria-pressed={tab === t} onClick={() => pick(t)}>
            {t === 'Разборы' && <Highlighter />}
            {t}
            <span>{counts[i]}</span>
          </button>
        ))}
      </div>
      {demo ? (
        <div className="shelf-empty">
          Выйди из демо, чтобы добавить {books ? 'книгу' : 'PDF, ссылку или текст'} в свою библиотеку.
        </div>
      ) : !counts[tabs.indexOf(tab)] ? (
        <div className="shelf-empty">
          <BookOpen />
          <h2>
            {!data.length
              ? books
                ? 'Здесь будут твои книги'
                : 'Здесь будут твои статьи'
              : term
                ? 'Ничего не найдено'
                : tab === 'Разборы'
                  ? 'Разборов пока нет'
                  : books
                    ? 'Здесь пока нет книг'
                    : 'Здесь пока нет статей'}
          </h2>
          <p>
            {!data.length
              ? books
                ? 'Добавь PDF с Mac или по прямой ссылке. Создавать предмет не нужно.'
                : 'Добавь PDF, ссылку или текст. Создавать предмет не нужно.'
              : tab === 'Разборы' && !term
                ? 'В ридере выдели текст и попроси объяснение или гайд.'
                : 'Попробуй другой запрос или фильтр.'}
          </p>
          {!!data.length && (
            <button
              className="link"
              onClick={() => {
                limit('all')
                pick('Все')
                search('')
              }}
            >
              {books ? 'Показать все книги' : 'Показать все статьи'}
            </button>
          )}
        </div>
      ) : (
        rows.map((row) => {
          const { owner, article: a, notes, status } = row,
            key = (owner?.id || 'loose') + a.id,
            source = owner?.name || 'Без предмета',
            topic = owner?.steps?.find((t) => t.id === a.stepId)?.title,
            read = status === 'Прочитано',
            start = (target: ReaderTarget = { id: a.id }) => open(owner?.id || '', target)
          const reviewList = () =>
            notes.map((n) => (
              <button
                className="shelf-review"
                key={key + ('pin' in n.target ? n.target.pin : n.target.answer)}
                onClick={() => start(n.target)}
              >
                <small>
                  {kinds[n.kind]} · {source} · {a.title} · {locationLabel(a, n.index)}
                </small>
                <b>{n.title}</b>
                <span>{n.body.slice(0, 300)}</span>
                <ChevronRight />
              </button>
            ))
          if (tab === 'Разборы') return reviewList()
          if (tab !== 'Все' && tab !== status) return null
          return (
            <article className="shelf-item" key={key}>
              <div className="shelf-format">
                {books ? <BookOpen /> : <FileText />}
                {a.webOnly ? 'Ссылка' : a.pdf ? 'PDF' : 'Текст'}
              </div>
              <div className="shelf-info">
                <small>
                  {source}
                  {owner?.archived ? ' · архив' : ''}
                  {topic && ' / ' + topic}
                </small>
                <button className="shelf-title" onClick={() => start()}>
                  {a.title}
                </button>
                {a.authors && <small>{a.authors}</small>}
                <div className="shelf-status">
                  <span data-state={status}>{status}</span>
                  <small>
                    {a.webOnly ? new URL(a.url!).hostname : locationLabel(a)}
                    {!a.webOnly &&
                      !read &&
                      ` · отмечено ${a.read.length} из ${a.sections.length} ${a.pdfHash ? 'стр.' : 'фр.'}`}
                  </small>
                  {!!notes.length && (
                    <button
                      className="link"
                      aria-expanded={expanded === key}
                      onClick={() => expand(expanded === key ? '' : key)}
                    >
                      Разборы · {notes.length}
                    </button>
                  )}
                </div>
                <progress
                  aria-label="Прогресс чтения"
                  value={read ? a.sections.length : a.read.length}
                  max={a.sections.length}
                />
              </div>
              <div className="shelf-actions">
                <button className="outline" onClick={() => start()}>
                  {a.webOnly ? 'К ссылке' : read ? 'Открыть' : status === 'Читаю' ? 'Продолжить' : 'Читать'}
                  <ChevronRight />
                </button>
                <button className="link" onClick={() => finish(row)}>
                  {read ? (
                    'Вернуть в чтение'
                  ) : (
                    <>
                      <Check />
                      Прочитано
                    </>
                  )}
                </button>
              </div>
              {expanded === key && !!notes.length && <div className="shelf-inline">{reviewList()}</div>}
            </article>
          )
        })
      )}
    </section>
  )
}
