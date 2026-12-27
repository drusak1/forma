import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { loadPdf, openBook } from './pdfEngine.ts'
import { PdfFlow, type Sheet } from './PdfFlow.tsx'
import { ChevronLeft, ChevronRight, Scan, Sparkles } from 'lucide-react'
import { crop } from './PdfSurface.tsx'
import { ArticleGuide } from './ArticleGuide.tsx'
import type { Anchor, Pin } from './annotations.ts'
import type { Article } from './research.ts'
import type { Subject } from './domain.ts'
import { action } from './platform.ts'
export default function PdfReader({
  prepared,
  books = false,
  a,
  s,
  edit,
  model,
  blocked,
  settings,
  wait,
  fail,
  save,
  initialPin,
  practice,
}: {
  prepared: React.RefObject<import('pdfjs-dist').PDFDocumentLoadingTask | null>
  books?: boolean
  a: Article
  s: Pick<Subject, 'name' | 'goal'>
  initialPin?: Pin
  edit: (v: Article) => boolean
  model: string
  blocked: boolean
  settings: () => void
  wait: (v: string) => void
  fail: (msg: string) => void
  save: (pins: Pin[], ids: string[]) => boolean
  practice?: (text: string) => void
}) {
  const [doc, loaded] = useState<PDFDocumentProxy>(),
    [jump, scroll] = useState({ index: a.index, pin: initialPin?.id }),
    [whole, setWhole] = useState(false),
    [pages, cache] = useState<Map<number, Sheet>>(() => new Map()),
    [zoom, scale] = useState(1),
    [selection, set] = useState<Anchor | undefined>(
      initialPin
        ? { index: initialPin.index, offset: initialPin.offset, quote: initialPin.quote, box: initialPin.box }
        : undefined,
    ),
    [open, show] = useState<string[] | null>(initialPin ? [initialPin.id] : []),
    [area, draw] = useState(false),
    [error, report] = useState('')
  const index = a.index,
    scope = selection?.index ?? index,
    sheet = pages.get(scope),
    text = sheet?.text
  function register(i: number, value?: Sheet) {
    cache((old) => {
      if (!value && !old.has(i)) return old
      const next = new Map(old)
      if (value) next.set(i, value)
      else next.delete(i)
      return next
    })
  }
  useEffect(() => {
    let stale = false,
      task: ReturnType<typeof loadPdf> | undefined
    async function start() {
      if (books) {
        task =
          prepared.current ??
          (await openBook(a.pdfHash!, () => {
            if (!stale) report('Локальная копия книги изменилась. Добавь PDF повторно.')
          }))
        prepared.current = null
        if (stale) {
          await task.destroy()
          return
        }
      } else {
        const r = await action('article', { op: 'pdf-read', hash: a.pdfHash })
        if (stale) return
        if (!r.pdfBytes) throw Error(r.error || 'Файл не найден.')
        task = loadPdf(r.pdfBytes)
      }
      const document = await task.promise
      if (document.numPages !== a.sections.length) throw Error('Не совпадает число страниц PDF.')
      if (!stale) loaded(document)
    }
    start().catch((e) => {
      if (!stale) report(e.message)
    })
    return () => {
      stale = true
      void task?.destroy()
    }
  }, [a.pdfHash, books])
  function choose(p?: Anchor) {
    setWhole(false)
    set(p && { index: p.index, offset: p.offset, quote: p.quote, box: p.box })
    draw(false)
  }
  function clear() {
    choose()
    window.getSelection()?.removeAllRanges()
    fail('')
  }
  function move(i: number) {
    if (i === index || i < 0 || i >= a.sections.length) return
    if (!edit({ ...a, index: i })) return
    if (i !== selection?.index) {
      set(undefined)
      setWhole(false)
      if (open !== null) show([])
    }
  }
  function go(i: number, p?: Pin) {
    if (i < 0 || i >= a.sections.length) return
    move(i)
    clear()
    choose(p)
    show(p ? [p.id] : [])
    scroll({ index: i, pin: p?.id })
  }
  function target(): Anchor {
    if (!selection && !whole) throw Error('Выдели фрагмент или выбери страницу.')
    if (text === undefined || !sheet?.canvas.isConnected) throw Error('Дождись загрузки страницы.')
    if (selection?.box) return selection
    if (!text.trim()) throw Error('На странице нет текста. Выдели область изображения.')
    if (selection && !text.startsWith(selection.quote, selection.offset))
      throw Error('Цитата не совпадает. Выдели текст заново.')
    if ((selection?.quote || text).length > 16000) throw Error('Выдели фрагмент до 16 000 знаков.')
    return selection || { index: scope, quote: text, offset: 0 }
  }
  const section = { page: scope + 1, text: text || '' },
    view = { ...a, index: scope, sections: a.sections.map((v, i) => (i === scope ? section : v)) }
  return (
    <div className="pdf-reader">
      <div className="row pdf-controls">
        <button className="icon" aria-label="← Назад" disabled={!index} onClick={() => go(index - 1)}>
          <ChevronLeft />
        </button>
        <label className="row">
          {books ? (
            <input
              key={index}
              aria-label="Страница книги"
              type="number"
              min={1}
              max={a.sections.length}
              defaultValue={index + 1}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  const n = e.currentTarget.valueAsNumber
                  if (Number.isInteger(n) && n >= 1 && n <= a.sections.length) go(n - 1)
                  else e.currentTarget.reportValidity()
                }
              }}
              onBlur={(e) => {
                e.currentTarget.value = String(index + 1)
              }}
              required
            />
          ) : (
            <select aria-label="Страница PDF" value={index} onChange={(e) => go(+e.target.value)}>
              {a.sections.map((v, i) => (
                <option value={i} key={i}>
                  {a.read.includes(i) ? '✓ ' : ''}
                  {v.page}
                </option>
              ))}
            </select>
          )}{' '}
          / {a.sections.length}
        </label>
        <button
          className="icon"
          aria-label="Далее →"
          disabled={index + 1 === a.sections.length}
          onClick={() => go(index + 1)}
        >
          <ChevronRight />
        </button>
        <button
          aria-label="Уменьшить PDF"
          disabled={zoom <= 0.5}
          onClick={() => {
            scale(zoom - 0.25)
          }}
        >
          −
        </button>
        <b>{zoom * 100}%</b>
        <button
          aria-label="Увеличить PDF"
          disabled={zoom >= 2.5}
          onClick={() => {
            scale(zoom + 0.25)
          }}
        >
          +
        </button>
        <button
          className={area ? 'primary' : 'outline'}
          aria-pressed={area}
          disabled={!doc}
          onClick={() => {
            clear()
            draw(!area)
          }}
        >
          <Scan /> {area ? 'Отменить выделение' : 'Выделить область'}
        </button>
        <button
          className="page-scope"
          disabled={!pages.has(index)}
          aria-pressed={whole}
          title="Выбрать только текущую страницу для разбора"
          onClick={() => {
            clear()
            if (!pages.get(index)?.text.trim() && !whole) {
              choose({
                index,
                quote: `Снимок страницы ${index + 1}`,
                offset: 0,
                box: { x: 0, y: 0, w: 1, h: 1 },
              })
            } else setWhole(!whole)
          }}
        >
          <Sparkles />
          Страница {index + 1}
        </button>
        <label className="row read-toggle" title="Отметить страницу прочитанной">
          <input
            type="checkbox"
            checked={a.read.includes(index)}
            onChange={(e) =>
              edit({ ...a, read: e.target.checked ? [...a.read, index] : a.read.filter((i) => i !== index) })
            }
          />
          Прочитано
        </label>
      </div>
      {error ? (
        <div role="alert">{error}</div>
      ) : !doc ? (
        <small>Открываю PDF…</small>
      ) : (
        <ArticleGuide
          s={s}
          a={view}
          model={model}
          settings={settings}
          wait={wait}
          fail={fail}
          blocked={blocked || text === undefined || area}
          quote={selection?.quote || ''}
          clear={clear}
          chosen={target}
          select={() => {}}
          open={open}
          show={show}
          save={(pins, ids) => {
            if (!save(pins, ids)) return false
            const first = pins.find((p) => p.id === ids[0])
            if (first || !ids.length) choose(first)
            show(ids)
            return true
          }}
          jump={(p) => go(p.index, p)}
          pdf={{
            select: choose,
            area,
            box: selection?.box,
            whole,
            image: (b) => crop(sheet?.canvas || null, b),
            render: (pins, activate) => (
              <PdfFlow
                doc={doc}
                zoom={zoom}
                current={index}
                jump={jump}
                active={move}
                sheet={register}
                area={area}
                selection={selection}
                select={choose}
                pins={pins}
                open={open || []}
                activate={activate}
              />
            ),
          }}
        >
          {null}
        </ArticleGuide>
      )}
      {practice && selection && !selection.box && (
        <button
          className="link"
          onClick={() =>
            practice(`${books ? 'Книга' : 'Статья'} «${a.title}», стр. ${scope + 1}: ${selection.quote}`)
          }
        >
          К практике по выделению
        </button>
      )}
    </div>
  )
}
