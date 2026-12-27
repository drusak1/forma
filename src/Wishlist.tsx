import { useState } from 'react'
import { Star } from 'lucide-react'
import { uid } from './domain.ts'
import { action } from './platform.ts'
import type { Wish } from './strategy.ts'

const views = ['Хочу', 'Сбылось', 'Архив'] as const
const viewOf = (w: Wish) => (w.fulfilled ? 'Сбылось' : w.archived ? 'Архив' : 'Хочу')
function WishForm({
  wish,
  submit,
  cancel,
}: {
  wish?: Wish
  submit: (v: Pick<Wish, 'title' | 'category' | 'price' | 'url' | 'note'>) => boolean
  cancel?: () => void
}) {
  const [error, warn] = useState('')
  return (
    <form
      className="stack wish-form"
      onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget,
          data = new FormData(form),
          field = (name: string) => String(data.get(name) || '').trim()
        const title = field('title')
        if (!title) return warn('Введи название желания.')
        let url = field('url')
        if (url) {
          try {
            const link = new URL(url)
            if (link.protocol !== 'https:' || link.username || link.password || link.href.length > 2048)
              throw Error()
            url = link.href
          } catch {
            return warn('Проверь ссылку: нужен адрес https:// без логина и пароля, до 2048 знаков.')
          }
        }
        warn('')
        if (
          submit({
            title,
            category: field('category') || undefined,
            price: field('price') || undefined,
            url: url || undefined,
            note: field('note') || undefined,
          }) &&
          !wish
        ) {
          form.reset()
          form.querySelector('details')?.removeAttribute('open')
          form.querySelector('input')?.focus()
        }
      }}
    >
      <div className="row">
        <input
          required
          name="title"
          aria-label="Название желания"
          maxLength={200}
          defaultValue={wish?.title}
          placeholder="Чего хочется?"
        />
        <button className="primary">{wish ? 'Сохранить изменения' : 'Добавить желание'}</button>
        {cancel && (
          <button type="button" className="link" onClick={cancel}>
            Отмена
          </button>
        )}
      </div>
      <details open={!!wish || undefined}>
        <summary>Категория, цена, ссылка и заметка</summary>
        <div className="plan-fields">
          <label>
            Категория
            <input
              name="category"
              maxLength={60}
              defaultValue={wish?.category}
              placeholder="Например, путешествия"
            />
          </label>
          <label>
            Цена
            <input name="price" maxLength={60} defaultValue={wish?.price} placeholder="Например, до 500 zł" />
          </label>
        </div>
        <label>
          Ссылка
          <input
            name="url"
            inputMode="url"
            maxLength={2048}
            defaultValue={wish?.url}
            placeholder="https://"
          />
        </label>
        <label className="jr-field">
          Заметка
          <textarea
            name="note"
            rows={2}
            maxLength={2000}
            defaultValue={wish?.note}
            placeholder="Что важно запомнить?"
          />
        </label>
      </details>
      {error && <small role="alert">{error}</small>}
    </form>
  )
}
export function Wishlist({
  items,
  today,
  update,
}: {
  items: Wish[]
  today: string
  update: (fn: (items: Wish[]) => Wish[]) => boolean
}) {
  const [view, pick] = useState<(typeof views)[number]>('Хочу'),
    [query, search] = useState(''),
    [editing, edit] = useState('')
  const change = (id: string, data: Partial<Wish>) =>
    update((rows) => rows.map((w) => (w.id === id ? { ...w, ...data } : w)))
  const shown = items.filter(
    (w) =>
      viewOf(w) === view &&
      [w.title, w.category, w.note, w.price].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  if (view === 'Хочу') shown.sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite))
  if (view === 'Сбылось') shown.sort((a, b) => b.fulfilled!.localeCompare(a.fulfilled!))
  return (
    <section className="card stack wishlist">
      <header>
        <h2>Вишлист</h2>
        <small>Без сроков и напоминаний · не входит в сводку для ИИ</small>
      </header>
      <WishForm
        submit={(fields) => {
          const item = { id: uid(), at: today, ...fields }
          if (!update((rows) => [item, ...rows])) return false
          pick('Хочу')
          search('')
          return true
        }}
      />
      <div className="row">
        {views.map((v) => (
          <button
            type="button"
            key={v}
            className="outline"
            aria-pressed={view === v}
            onClick={() => {
              pick(v)
              edit('')
              search('')
            }}
          >
            {v} · {items.filter((w) => viewOf(w) === v).length}
          </button>
        ))}
        {items.length > 0 && (
          <input
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
            aria-label="Поиск по вишлисту"
            placeholder="Поиск по списку"
          />
        )}
      </div>
      {!shown.length && (
        <p>
          {query
            ? 'Ничего не найдено.'
            : view === 'Хочу'
              ? 'Здесь можно собирать и вещи, и впечатления. Для начала хватит названия.'
              : view === 'Сбылось'
                ? 'Здесь будут исполненные желания.'
                : 'Архив пуст.'}
        </p>
      )}
      {shown.map((w) => (
        <article className="jr-line stack wish-item" key={w.id}>
          {editing === w.id ? (
            <WishForm
              wish={w}
              cancel={() => edit('')}
              submit={(fields) => {
                if (!change(w.id, fields)) return false
                edit('')
                search('')
                return true
              }}
            />
          ) : (
            <>
              <div className="row">
                {view === 'Хочу' && (
                  <button
                    type="button"
                    className="icon"
                    aria-pressed={!!w.favorite}
                    aria-label={w.favorite ? 'Убрать из избранного' : 'В избранное'}
                    title={w.favorite ? 'Убрать из избранного' : 'В избранное'}
                    onClick={() => change(w.id, { favorite: !w.favorite })}
                  >
                    <Star size={18} fill={w.favorite ? 'currentColor' : 'none'} />
                  </button>
                )}
                <span>
                  <strong>{w.title}</strong>
                </span>
                {w.price && <b className="wish-price">{w.price}</b>}
              </div>
              <small>
                {w.category && `${w.category} · `}
                {w.fulfilled ? `Сбылось ${w.fulfilled}` : `Добавлено ${w.at}`}
              </small>
              {w.note && <p className="wish-note">{w.note}</p>}
              <div className="row">
                {w.url && (
                  <button className="link" title={w.url} onClick={() => void action('link', w.url)}>
                    Открыть ссылку ↗
                  </button>
                )}
                {view === 'Хочу' ? (
                  <button className="outline" onClick={() => change(w.id, { fulfilled: today })}>
                    Сбылось
                  </button>
                ) : (
                  <button
                    className="outline"
                    onClick={() => change(w.id, { fulfilled: undefined, archived: false })}
                  >
                    Вернуть в «Хочу»
                  </button>
                )}
                <button className="link" onClick={() => edit(w.id)}>
                  Изменить
                </button>
                {view === 'Хочу' && (
                  <button className="link" onClick={() => change(w.id, { archived: true })}>
                    В архив
                  </button>
                )}
              </div>
            </>
          )}
        </article>
      ))}
    </section>
  )
}
