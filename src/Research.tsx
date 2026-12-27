import { stage, type ArticleContext, type ReaderTarget } from './articleShelf.ts'
import { ArticleGuide } from './ArticleGuide.tsx'
import { anchor, type Pin } from './annotations.ts'
import { uid } from './domain.ts'
import { LabButton } from './Workshop.tsx'
import { referenceLinks } from './experiments.ts'
import { Plot } from './Plot.tsx'
import { parsePlot } from './plots.ts'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react'
import {
  articleFrom,
  askArticle,
  attention,
  numpy,
  type Source,
  type Imported,
  type Lab,
  type Article,
} from './research.ts'
import type { Subject, Step } from './domain.ts'
import { action } from './platform.ts'
import { Rich, Modal } from './ui.tsx'
import './reading.css'
const PdfReader = lazy(() => import('./PdfReader.tsx'))
const defaultQ = 'Объясни идею и покажи пример'
const initLab: Lab = { size: 16, seed: 1, predict: '', revealed: false }
function AttentionLab({ lab, set }: { lab: Lab; set: (l: Lab) => void }) {
  const { raw, scaled } = attention(lab.size, lab.seed)
  return (
    <section className="attention">
      <h3>Scaled Dot-Product Attention · §3.2.1</h3>
      <p>
        Что произойдёт с весами после деления QKᵀ на √d? Синтетические данные, не измерения авторов. В обеих
        матрицах одинаковые Q и K.
      </p>
      <div className="row">
        <label>
          Размерность d = {lab.size}
          <input
            type="range"
            min="1"
            max="256"
            value={lab.size}
            onChange={(e) => set({ ...lab, size: +e.target.value })}
          />
        </label>
        <button className="outline" onClick={() => set({ ...lab, seed: (lab.seed % 9) + 1 })}>
          Сменить данные · {lab.seed}
        </button>
      </div>
      {!lab.revealed ? (
        <div className="row">
          {['Станут ровнее', 'Не изменятся', 'Станут резче'].map((p) => (
            <button className="outline" key={p} onClick={() => set({ ...lab, predict: p, revealed: true })}>
              {p}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="heat-pair">
            {[raw, scaled].map((matrix, i) => (
              <div key={i}>
                <b>{i ? 'С делением' : 'Без деления'}</b>
                <div className="heat-matrix">
                  {matrix.flat().map((w, j) => (
                    <span
                      key={j}
                      style={{
                        background: `rgba(55,92,236,${0.05 + 0.95 * w})`,
                        color: w > 0.58 ? 'white' : 'inherit',
                      }}
                    >
                      {(w * 100).toFixed(1)}%
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <small>
            Прогноз: {lab.predict}.{' '}
            {lab.size === 1
              ? 'При d = 1 делим на единицу, отличий нет.'
              : 'Деление уменьшает разницу логитов, и softmax распределяет вес ровнее.'}{' '}
            Сумма каждой строки — 1 до округления.
          </small>
          <button className="link" onClick={() => set({ ...lab, revealed: false })}>
            Повторить прогноз
          </button>
        </>
      )}
      <details>
        <summary>Воспроизвести на NumPy</summary>
        <pre>{numpy(lab.size, lab.seed)}</pre>
      </details>
      <button className="link" onClick={() => action('link', 'https://arxiv.org/pdf/1706.03762#page=4')}>
        Оригинал · формула (1) <ExternalLink />
      </button>
    </section>
  )
}
export function Research({
  books = false,
  shelf,
  s,
  model,
  blocked,
  initial,
  practice,
  save,
  close,
  settings,
}: {
  s: ArticleContext
  books?: boolean
  shelf?: { subjects: Subject[]; owner: string; choose: (id: string) => void }
  model: string
  blocked: boolean
  practice?: (step: Step, material: string) => void
  initial?: ReaderTarget
  save: (a: Article[]) => boolean
  close: () => void
  settings: () => void
}) {
  const prepared = useRef<import('pdfjs-dist').PDFDocumentLoadingTask | null>(null)
  useEffect(
    () => () => {
      void prepared.current?.destroy()
    },
    [],
  )
  const all = s.articles || [],
    [id, select] = useState(initial?.id || ''),
    [url, setUrl] = useState(''),
    [text, write] = useState(''),
    [title, name] = useState(''),
    [authors, author] = useState(''),
    [step, link] = useState(initial?.stepId || ''),
    [query, search] = useState(initial?.query || ''),
    [papers, list] = useState<Source[]>([]),
    [details, setDetails] = useState(false),
    [busy, wait] = useState(''),
    [error, fail] = useState(''),
    [quote, mark] = useState(''),
    [whole, setWhole] = useState(false),
    [opened, showPins] = useState<string[] | null>([]),
    [pos, position] = useState(0),
    [question, ask] = useState(defaultQ)
  const a = all.find((x) => x.id === id),
    section = a?.sections[a.index]
  const initialPin = a?.pins?.find((p) => p.id === initial?.pin)
  useEffect(() => {
    if (!a || !initial || id !== initial.id) return
    if (initialPin && !a.pdfHash) focusPin(initialPin)
    if (initial.answer !== undefined)
      requestAnimationFrame(() =>
        document.getElementById('review-' + initial.answer)?.scrollIntoView({ block: 'center' }),
      )
  }, [])
  useEffect(() => {
    setWhole(false)
  }, [id, a?.index, quote])
  const linked = s.steps?.find((t) => t.id === a?.stepId)
  const paper = useRef<HTMLTextAreaElement>(null)
  function selection() {
    const t = paper.current
    return t ? t.value.slice(t.selectionStart, t.selectionEnd) : quote
  }
  function chosen(v: Article) {
    const selected = selection()
    if (!selected && !whole) throw Error('Выдели текст или выбери текущий фрагмент.')
    if (selected !== quote) throw Error('Выделение изменилось. Проверь текст и нажми ещё раз.')
    return anchor(
      v,
      selected || v.sections[v.index].text,
      selected ? (paper.current?.selectionStart ?? pos) : 0,
    )
  }
  function focusPin(p: Pin) {
    showPins([p.id])
    position(p.offset)
    mark(p.quote)
    requestAnimationFrame(() => {
      document.querySelector(`.marked-paper [data-pins~="${p.id}"]`)?.scrollIntoView({ block: 'nearest' })
      document.getElementById('pin-' + p.id)?.scrollIntoView({ block: 'nearest' })
    })
  }
  function storePins(v: Article, pins: Pin[], ids: string[]) {
    if (pins.length > 250) {
      fail('Лимит — 250 пометок. Убери ненужные.')
      return false
    }
    const first = pins.find((p) => p.id === ids[0])
    const next = { ...v, pins, index: v.pdfHash ? v.index : (first?.index ?? v.index) }
    if (new Blob([JSON.stringify(all.map((x) => (x.id === v.id ? next : x)))]).size > 8000000) {
      fail('Не хватает места в библиотеке.')
      return false
    }
    if (!edit(next)) return false
    fail('')
    if (v.pdfHash) return true
    if (first) focusPin(first)
    else mark('')
    showPins(ids)
    return true
  }
  function capture() {
    mark(selection())
  }
  function extend(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !['ArrowRight', 'ArrowLeft'].includes(e.key))
      return
    const t = e.currentTarget,
      back = t.selectionDirection === 'backward'
    const anchor = back ? t.selectionEnd : t.selectionStart,
      head = back ? t.selectionStart : t.selectionEnd
    const right = e.key === 'ArrowRight',
      ch = right ? Array.from(t.value.slice(head))[0] : Array.from(t.value.slice(0, head)).at(-1)
    if (!ch) return
    const dest = head + (right ? 1 : -1) * ch.length
    e.preventDefault()
    t.setSelectionRange(
      Math.min(dest, anchor),
      Math.max(dest, anchor),
      dest < anchor ? 'backward' : 'forward',
    )
    capture()
  }
  function edit(v: Article) {
    if (v.read !== a?.read) v = { ...v, finished: undefined }
    v = { ...v, openedAt: Date.now() }
    if (save(all.map((x) => (x.id === v.id ? v : x)))) return true
    fail('Не удалось записать материал.')
    return false
  }
  function jump(v: Article, index: number, excerpt?: string, offset?: number) {
    if (edit({ ...v, index })) {
      mark('')
      showPins(excerpt ? null : [])
      fail('')
      if (excerpt)
        requestAnimationFrame(() => {
          const t = paper.current
          if (!t || t.value !== v.sections[index].text) return
          const start =
            offset !== undefined && t.value.startsWith(excerpt, offset) ? offset : t.value.indexOf(excerpt)
          if (start < 0) return
          t.focus()
          t.setSelectionRange(start, start + excerpt.length)
          mark(excerpt)
          t.scrollIntoView({ block: 'center' })
        })
    }
  }
  function saveImported(v: Article) {
    const next = a?.webOnly
      ? all.map((x) =>
          x === a
            ? {
                ...v,
                id: x.id,
                title: x.title,
                authors: x.authors || v.authors,
                url: x.url,
                stepId: x.stepId,
                openedAt: Date.now(),
                finished: x.finished,
              }
            : x,
        )
      : [v, ...all]
    if (new Blob([JSON.stringify(next)]).size > 8000000 || !save(next)) return false
    select(a?.webOnly ? a.id : v.id)
    return true
  }
  function add(input: Imported) {
    const article = articleFrom(input, step || undefined)
    const same = all
      .filter((x) => !x.pdfHash && !x.webOnly)
      .find((x) =>
        article.url
          ? x.url === article.url
          : x.title === article.title && x.sections[0].text === article.sections[0].text,
      )
    if (same) {
      select(same.id)
      return
    }
    if (!saveImported(article)) throw Error('Не удалось сохранить статью. Лимит библиотеки — 8 МБ текста.')
    else {
      write('')
      setUrl('')
      name('')
    }
  }
  async function load(op: 'file' | 'link' | 'text' | 'search', item?: Source) {
    fail('')
    wait(op)
    try {
      if (op === 'text') {
        add({ title, authors: '', pages: [text], pdf: false })
        return
      }
      const r = await action(books ? 'reader-book' : 'article', { op, url: item?.url || url.trim(), query })
      if (r.error) {
        fail(r.error)
        return
      }
      const file = r.bookFile || r.pdfFile
      if (file) {
        const { hash, url: source, title: label } = file
        const control = (op: string) =>
          action(books ? 'reader-book' : 'article', { op: books ? op : 'pdf-' + op, hash })
        try {
          const engine = await import('./pdfEngine.ts')
          if (r.bookFile)
            prepared.current = await engine.openBook(hash, () =>
              fail('Не удалось прочитать книгу. Добавь PDF повторно.'),
            )
          const meta = prepared.current
            ? await engine.inspectBook(prepared.current)
            : { count: await engine.inspectPdf(r.pdfFile!.bytes), authors: '', title: '' }
          const count = meta.count
          const saved = await control('store')
          if (saved.error) throw Error(saved.error)
          const duplicate = all.find((x) => x.pdfHash === hash)
          if (duplicate) {
            select(duplicate.id)
            return
          }
          const v: Article = {
            id: uid(),
            title: (title.trim() || item?.title || meta.title || label).slice(0, 250),
            authors: (authors.trim() || item?.authors || meta.authors || '').slice(0, 500),
            pdf: true,
            pdfHash: hash,
            url: source,
            stepId: step || undefined,
            index: 0,
            sections: Array.from({ length: count }, (_, i) => ({ page: i + 1, text: '' })),
            history: [],
            read: [],
          }
          if (!saveImported(v)) {
            await control('remove')
            throw Error('Не удалось добавить PDF в библиотеку.')
          }
          name('')
          setUrl('')
          return
        } catch (e) {
          await prepared.current?.destroy()
          prepared.current = null
          throw e
        } finally {
          await control('discard')
        }
      }
      if (r.papers) {
        list(r.papers)
        if (!r.papers.length) fail('Публикации не найдены. Уточни название или DOI.')
      }
      if (r.article)
        add({
          ...r.article,
          ...(item ? { authors: item.authors, title: item.title } : {}),
          ...(title.trim() ? { title } : {}),
        })
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Не удалось разобрать статью.')
    } finally {
      wait('')
    }
  }
  async function explain(v: Article, fragment: string) {
    if (!model) {
      settings()
      return
    }
    const offset = selection() === fragment ? (paper.current?.selectionStart ?? pos) : 0
    wait('ask')
    fail('')
    try {
      const r = await action('ask', { model, messages: askArticle(s, v, fragment, question) })
      if (!r.answer) {
        fail(r.error || 'Нет ответа тьютора.')
        return
      }
      const entry = {
        index: v.index,
        at: Date.now(),
        question,
        quote: fragment,
        offset,
        answer: r.answer.slice(0, 20000),
      }
      const next = { ...v, history: [entry, ...v.history].slice(0, 50) }
      if (new Blob([JSON.stringify(all.map((x) => (x.id === v.id ? next : x)))]).size > 8000000) {
        fail('Не хватает места в библиотеке.')
        return
      }
      if (edit(next)) ask(defaultQ)
    } finally {
      wait('')
    }
  }
  function stepOptions() {
    return (
      <>
        <option value="">Без привязки</option>
        {s.steps?.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
          </option>
        ))}
      </>
    )
  }
  return (
    <Modal
      title={
        books
          ? a
            ? 'Библиотека книг'
            : 'Добавить книгу'
          : shelf
            ? a
              ? 'Библиотека статей'
              : 'Добавить статью'
            : 'Статьи и первоисточники'
      }
      close={() => {
        if (!busy) close()
      }}
    >
      <div className={a?.pdfHash ? 'reader flow-reader' : 'reader'}>
        {error && <div role="alert">{error}</div>}
        {busy && (
          <div role="status">
            {busy === 'ask' ? 'Разбираю фрагмент…' : 'Читаю источник…'}
            {busy === 'ask' && (
              <button className="link" onClick={() => action('cancel')}>
                Отменить
              </button>
            )}
          </div>
        )}
        <fieldset disabled={!!busy}>
          {a && section ? (
            <>
              <div className="row reader-top">
                <button
                  className="link"
                  onClick={() => {
                    if (shelf) {
                      close()
                      return
                    }
                    select('')
                    showPins([])
                    mark('')
                    fail('')
                  }}
                >
                  <ChevronLeft />
                  {books ? 'К книгам' : 'К статьям'}
                </button>
                {a.pdfHash ? (
                  <h2 className="flex" title={a.title}>
                    {a.title}
                  </h2>
                ) : (
                  <div className="flex" />
                )}
                {a.pdfHash && (
                  <button className="link" aria-expanded={details} onClick={() => setDetails(!details)}>
                    Сведения
                  </button>
                )}
                {a.url && (
                  <button
                    className="link"
                    onClick={() =>
                      action('link', a.pdf ? a.url!.split('#')[0] + '#page=' + section.page : a.url)
                    }
                  >
                    Оригинал <ExternalLink />
                  </button>
                )}
              </div>
              {!a.pdfHash && <h2>{a.title}</h2>}
              {a.webOnly ? (
                <>
                  <small>{a.url}</small>
                  <p>
                    Сохранена ссылка. Открой оригинал в браузере или загрузи доступный текст либо PDF в Forma.
                    При загрузке приложение обратится к сайту, но не отправит статью в ИИ.
                  </p>
                  <div className="row">
                    <button className="primary" onClick={() => load('link', a)}>
                      Загрузить для чтения
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div
                    className={a.pdfHash ? 'reader-meta' : 'reader-facts'}
                    hidden={!!a.pdfHash && !details}
                  >
                    <small>
                      {a.authors || 'Автор не указан'} ·{' '}
                      {a.url || (a.pdfHash ? 'PDF · на этом Mac' : 'Локальный текст')} ·{' '}
                      {a.finished
                        ? books
                          ? 'Книга прочитана'
                          : 'Статья прочитана'
                        : `Прочитано ${a.read.length} из ${a.sections.length}`}
                    </small>
                    <progress
                      value={stage(a) === 'Прочитано' ? a.sections.length : a.read.length}
                      max={a.sections.length}
                    />
                    <div className="row">
                      {s.steps?.length ? (
                        <label className="flex">
                          Тема графа
                          <select
                            value={a.stepId || ''}
                            onChange={(e) => edit({ ...a, stepId: e.target.value || undefined })}
                          >
                            {stepOptions()}
                          </select>
                        </label>
                      ) : null}
                      {!a.pdfHash && (
                        <>
                          <button
                            className="icon"
                            title="Предыдущий фрагмент"
                            disabled={!a.index}
                            onClick={() => jump(a, a.index - 1)}
                          >
                            <ChevronLeft />
                          </button>
                          <label className="flex">
                            Место чтения
                            <select value={a.index} onChange={(e) => jump(a, +e.target.value)}>
                              {a.sections.map((v, i) => (
                                <option key={i} value={i}>
                                  {a.read.includes(i) ? '✓ ' : ''}
                                  {i + 1} · {a.pdf ? `стр. ${v.page} · ` : ''}
                                  {v.text.slice(0, 65)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            className="icon"
                            title="Следующий фрагмент"
                            disabled={a.index === a.sections.length - 1}
                            onClick={() => jump(a, a.index + 1)}
                          >
                            <ChevronRight />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {a.pdfHash ? (
                    <Suspense fallback={<small>Загружаю ридер…</small>}>
                      <PdfReader
                        prepared={prepared}
                        books={books}
                        key={a.id}
                        initialPin={initialPin}
                        a={a}
                        s={s}
                        edit={edit}
                        model={model}
                        blocked={!!busy || blocked}
                        settings={settings}
                        wait={wait}
                        fail={fail}
                        save={(pins, ids) => storePins(a, pins, ids)}
                        practice={
                          linked && !linked.practice && practice
                            ? (text) => practice(linked, text)
                            : undefined
                        }
                      />
                    </Suspense>
                  ) : (
                    <>
                      <ArticleGuide
                        key={a.id + ':' + a.index}
                        s={s}
                        a={a}
                        model={model}
                        blocked={!!busy || blocked}
                        settings={settings}
                        wait={wait}
                        fail={fail}
                        textScope={{ whole, choose: () => setWhole(!whole) }}
                        quote={quote}
                        clear={() => {
                          paper.current?.setSelectionRange(0, 0)
                          window.getSelection()?.removeAllRanges()
                          mark('')
                          position(0)
                        }}
                        chosen={() => chosen(a)}
                        select={(t, n) => {
                          mark(t)
                          position(n)
                        }}
                        open={opened}
                        show={showPins}
                        save={(pins, ids) => storePins(a, pins, ids)}
                        jump={(pin) => {
                          if (pin.index === a.index || edit({ ...a, index: pin.index })) focusPin(pin)
                        }}
                      >
                        <textarea
                          key={a.index}
                          aria-label="Исходный фрагмент"
                          className="paper-text"
                          readOnly
                          value={section.text}
                          ref={paper}
                          onKeyDown={extend}
                          onSelect={capture}
                          onMouseUp={capture}
                          onKeyUp={capture}
                          onBlur={capture}
                        />
                      </ArticleGuide>
                      <div className="row">
                        <label className="row">
                          <input
                            type="checkbox"
                            checked={a.read.includes(a.index)}
                            onChange={(e) =>
                              edit({
                                ...a,
                                read: e.target.checked
                                  ? [...a.read, a.index]
                                  : a.read.filter((i) => i !== a.index),
                              })
                            }
                          />
                          Прочитано
                        </label>
                        <div className="flex" />
                        <button
                          className="link"
                          onClick={() => ask('Дай воспроизводимый код эксперимента с визуализацией')}
                        >
                          Код и график
                        </button>
                        <button
                          className="link"
                          onClick={() => ask('Проверь моё понимание на другом примере')}
                        >
                          Проверка
                        </button>
                      </div>
                      <div className="row">
                        <LabButton
                          topic={a.title}
                          source={quote.trim() || section.text}
                          label={quote.trim() ? 'Лаборатория по выделению' : 'Лаборатория по тексту'}
                        />
                        <button
                          className="link"
                          onClick={() =>
                            ask(
                              'Выдели ключевой тезис, приведи дословную опору из фрагмента, поясни допущения и отдельно укажи, что текст не доказывает.',
                            )
                          }
                        >
                          Проверить тезис
                        </button>
                      </div>
                      <References text={section.text} />
                      {linked && !linked.practice && practice && (
                        <div>
                          <button
                            className="outline"
                            onClick={() =>
                              practice(
                                linked,
                                `Статья «${a.title}», фрагмент ${a.index + 1}: ${selection().trim() || section.text}`,
                              )
                            }
                          >
                            К практике по фрагменту
                          </button>
                          <small>
                            Откроется новое занятие по теме «{linked.title}». Выделение или текущий фрагмент
                            попадёт в черновик. Отправка — вручную.
                          </small>
                        </div>
                      )}
                      {quote && <blockquote>{quote}</blockquote>}
                      <div className="row">
                        <input
                          className="flex"
                          aria-label="Вопрос к статье"
                          value={question}
                          maxLength={1500}
                          onChange={(e) => ask(e.target.value)}
                        />
                        <button
                          className="primary"
                          disabled={blocked || !question.trim() || (!quote && !whole)}
                          onClick={() => {
                            const selected = selection()
                            if (selected !== quote) {
                              mark(selected)
                              fail('Выделение изменилось. Проверь текст и нажми ещё раз.')
                              return
                            }
                            if (selected && !selected.trim()) {
                              fail('Выдели текст, а не только пробелы.')
                              return
                            }
                            if (selected || whole) void explain(a, selected || section.text)
                          }}
                        >
                          {model ? 'Разобрать' : 'Подключить ИИ'}
                        </button>
                      </div>
                      <small>
                        {quote || whole
                          ? 'В ИИ: выбранный текст, метаданные и вопрос.'
                          : 'Сначала выдели текст или выбери текущий фрагмент.'}
                      </small>
                      {a.history.map((h, i) => (
                        <details
                          id={'review-' + h.at}
                          key={h.at}
                          open={
                            (initial?.answer === undefined ? i === 0 : h.at === initial.answer) &&
                            h.index === a.index
                          }
                        >
                          <summary>
                            Фрагмент {h.index + 1} · {h.question}
                          </summary>
                          <blockquote>{h.quote}</blockquote>
                          <button className="link" onClick={() => jump(a, h.index, h.quote, h.offset)}>
                            К этому месту
                          </button>
                          <button
                            className="link"
                            onClick={() => {
                              const text = a.sections[h.index].text,
                                offset = h.offset ?? text.indexOf(h.quote)
                              if (
                                !h.quote.trim() ||
                                offset < 0 ||
                                !text.startsWith(h.quote, offset) ||
                                (h.offset === undefined && text.indexOf(h.quote, offset + 1) !== -1)
                              ) {
                                fail('Нельзя однозначно определить место цитаты.')
                                return
                              }
                              const pins = a.pins || [],
                                old = pins.find(
                                  (p) =>
                                    p.kind === 'answer' &&
                                    p.index === h.index &&
                                    p.offset === offset &&
                                    p.quote === h.quote &&
                                    p.body === h.answer,
                                )
                              const pin: Pin = old || {
                                id: uid(),
                                kind: 'answer',
                                index: h.index,
                                offset,
                                quote: h.quote,
                                title: h.question || 'Ответ на вопрос',
                                body: h.answer,
                              }
                              storePins(a, old ? pins : [...pins, pin], [pin.id])
                            }}
                          >
                            Закрепить у цитаты
                          </button>
                          <Analysis text={h.answer} />
                        </details>
                      ))}
                      {a.lab ? (
                        <AttentionLab lab={a.lab} set={(lab) => edit({ ...a, lab })} />
                      ) : (
                        /attention|внимани[ея]|scaled dot.product/i.test(a.title + ' ' + section.text) && (
                          <button className="outline" onClick={() => edit({ ...a, lab: initLab })}>
                            Эксперимент · Attention
                          </button>
                        )
                      )}
                    </>
                  )}
                </>
              )}
              <button
                hidden={!!a.pdfHash && !details}
                className="danger"
                onClick={() => {
                  if (
                    confirm(
                      books
                        ? 'Убрать книгу и её разборы из Forma? Исходный файл останется.'
                        : 'Убрать статью, пометки и её разборы из Forma? Исходный файл останется.',
                    ) &&
                    save(all.filter((x) => x.id !== a.id))
                  ) {
                    if (a.pdfHash)
                      void action(books ? 'reader-book' : 'article', {
                        op: books ? 'remove' : 'pdf-remove',
                        hash: a.pdfHash,
                      })
                    if (shelf) {
                      close()
                      return
                    }
                    select('')
                    showPins([])
                    mark('')
                  }
                }}
              >
                {books ? 'Убрать книгу' : 'Убрать статью'}
              </button>
            </>
          ) : (
            <>
              {shelf ? (
                <label>
                  Куда добавить
                  <select
                    aria-label={books ? 'Предмет книги' : 'Предмет статьи'}
                    value={shelf.owner}
                    onChange={(e) => {
                      shelf.choose(e.target.value)
                      link('')
                    }}
                  >
                    <option value="">Без предмета</option>
                    {shelf.subjects.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                all.map((v) => (
                  <button
                    className="listitem"
                    key={v.id}
                    onClick={() => {
                      select(v.id)
                      fail('')
                    }}
                  >
                    <BookOpen />
                    <div className="left flex">
                      <b>{v.title}</b>
                      <small>
                        Продолжить · {v.index + 1} / {v.sections.length} · разборов: {v.history.length} ·
                        пометок: {v.pins?.length || 0}
                      </small>
                    </div>
                    <ChevronRight />
                  </button>
                ))
              )}
              {!shelf && <h3>Добавить в «{s.name}»</h3>}
              <small>
                PDF до {books ? '256 МБ и 2500 страниц' : '64 МБ (по ссылке — 12 МБ) и 400 страниц'}{' '}
                сохраняется локально на этом Mac. В переносимой копии — пометки и место чтения, без самого
                PDF. Импорт не отправляет файл модели. Используй публичные ссылки без ключей доступа.
              </small>
              <div className="row">
                <input
                  aria-label={books ? 'Название книги' : 'Название статьи'}
                  className="flex"
                  placeholder="Название · необязательно"
                  maxLength={250}
                  value={title}
                  onChange={(e) => name(e.target.value)}
                />
                {books && (
                  <input
                    className="flex"
                    aria-label="Автор книги"
                    placeholder="Автор · необязательно"
                    maxLength={500}
                    value={authors}
                    onChange={(e) => author(e.target.value)}
                  />
                )}
                {!!s.steps?.length && (
                  <select
                    aria-label={books ? 'Тема книги' : 'Тема статьи'}
                    className="flex"
                    value={step}
                    onChange={(e) => link(e.target.value)}
                  >
                    {stepOptions()}
                  </select>
                )}
              </div>
              <div className="row">
                <input
                  aria-label={books ? 'Ссылка на книгу' : 'Ссылка на статью'}
                  className="flex"
                  type="url"
                  maxLength={2048}
                  placeholder={books ? 'Прямая HTTPS-ссылка на PDF' : 'https://… или arXiv'}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
                <button className="primary" disabled={!url.trim()} onClick={() => load('link')}>
                  Загрузить
                </button>
                <button className="outline" onClick={() => load('file')}>
                  {books ? 'Выбрать PDF' : 'PDF или текст'}
                </button>
              </div>
              {!books && (
                <>
                  <details>
                    <summary>Вставить текст</summary>
                    <textarea
                      aria-label="Текст статьи"
                      rows={6}
                      value={text}
                      maxLength={400000}
                      onChange={(e) => write(e.target.value)}
                    />
                    <button className="outline" disabled={!text.trim()} onClick={() => load('text')}>
                      Добавить текст
                    </button>
                  </details>
                  <h3>Откуда это следует?</h3>
                  <div className="row">
                    <input
                      className="flex"
                      aria-label="Поиск публикаций"
                      placeholder="Название, автор или DOI"
                      maxLength={250}
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <button className="outline" disabled={!query.trim()} onClick={() => load('search')}>
                      Найти в Crossref
                    </button>
                  </div>
                  <small>
                    Только этот запрос уйдёт в Crossref. Совпадение названия не подтверждает тезис. Сверь
                    утверждение с текстом оригинала.
                  </small>
                  {papers.map((v, i) => (
                    <div key={i}>
                      <b>{v.title}</b>
                      <small>
                        {v.authors} · {v.year}
                      </small>
                      <button className="link" onClick={() => action('link', v.url)}>
                        Открыть DOI
                      </button>
                      <button className="link" onClick={() => load('link', v)}>
                        Загрузить доступный текст
                      </button>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </fieldset>
      </div>
    </Modal>
  )
}

function Analysis({ text }: { text: string }) {
  const result = parsePlot(text)
  return (
    <>
      <Rich text={result.text} links={false} />
      {result.curve && <Plot curve={result.curve} />}
    </>
  )
}

function References({ text }: { text: string }) {
  const links = referenceLinks(text)
  if (!links.length) return null
  return (
    <details className="reader-references">
      <summary>Ссылки из текста · {links.length}</summary>
      <small>
        Идентификаторы из текущего фрагмента. Совпадение с публикацией не проверено. Открываются в браузере.
      </small>
      {links.map((link) => (
        <button className="link" key={link} onClick={() => action('link', link)}>
          {link}
          <ExternalLink />
        </button>
      ))}
    </details>
  )
}
