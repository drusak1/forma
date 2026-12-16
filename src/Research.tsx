import { LabButton } from './Workshop.tsx'
import { referenceLinks } from './experiments.ts'
import { Plot } from './Plot.tsx'
import { parsePlot } from './plots.ts'
import { useRef, useState } from 'react'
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
  s,
  model,
  blocked,
  initial,
  practice,
  save,
  close,
  settings,
}: {
  s: Subject
  model: string
  blocked: boolean
  practice?: (step: Step, material: string) => void
  initial?: { query?: string; id?: string; stepId?: string }
  save: (a: Article[]) => boolean
  close: () => void
  settings: () => void
}) {
  const all = s.articles || [],
    [id, select] = useState(initial?.id || ''),
    [url, setUrl] = useState(''),
    [text, write] = useState(''),
    [title, name] = useState(''),
    [step, link] = useState(initial?.stepId || ''),
    [query, search] = useState(initial?.query || ''),
    [papers, list] = useState<Source[]>([]),
    [busy, wait] = useState(''),
    [error, fail] = useState(''),
    [quote, mark] = useState(''),
    [question, ask] = useState(defaultQ)
  const a = all.find((x) => x.id === id),
    section = a?.sections[a.index]
  const linked = s.steps?.find((t) => t.id === a?.stepId)
  const paper = useRef<HTMLTextAreaElement>(null)
  function selection() {
    const t = paper.current
    return t ? t.value.slice(t.selectionStart, t.selectionEnd) : ''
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
    if (save(all.map((x) => (x.id === v.id ? v : x)))) return true
    fail('Не удалось записать материал.')
    return false
  }
  function jump(v: Article, index: number, excerpt?: string, offset?: number) {
    if (edit({ ...v, index })) {
      mark('')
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
  function add(input: Imported) {
    const article = articleFrom(input, step || undefined)
    const same = all.find((x) =>
      article.url
        ? x.url === article.url
        : x.title === article.title && x.sections[0].text === article.sections[0].text,
    )
    if (same) {
      select(same.id)
      return
    }
    if (new Blob([JSON.stringify([article, ...all])]).size > 8000000)
      throw Error('В предмете больше 8 МБ статей. Выбери фрагмент.')
    if (save([article, ...all])) {
      select(article.id)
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
      const r = await action('article', { op, url: item?.url || url.trim(), query })
      if (r.error) {
        fail(r.error)
        return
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
    const offset = selection() === fragment ? paper.current?.selectionStart : 0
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
        fail('Не хватает места в библиотеке статей этого предмета.')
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
      title="Статьи и первоисточники"
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="reader">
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
              <div className="row">
                <button
                  className="link"
                  onClick={() => {
                    select('')
                    mark('')
                    fail('')
                  }}
                >
                  <ChevronLeft />К статьям
                </button>
                <div className="flex" />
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
              <h2>{a.title}</h2>
              <small>
                {a.authors || 'Автор не указан'} · {a.url || 'Локальный текст'} · Прочитано {a.read.length} из{' '}
                {a.sections.length}
              </small>
              <progress value={a.read.length} max={a.sections.length} />
              <div className="row">
                <label className="flex">
                  Тема графа
                  <select
                    value={a.stepId || ''}
                    onChange={(e) => edit({ ...a, stepId: e.target.value || undefined })}
                  >
                    {stepOptions()}
                  </select>
                </label>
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
              </div>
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
              <div className="row">
                <label className="row">
                  <input
                    type="checkbox"
                    checked={a.read.includes(a.index)}
                    onChange={(e) =>
                      edit({
                        ...a,
                        read: e.target.checked ? [...a.read, a.index] : a.read.filter((i) => i !== a.index),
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
                <button className="link" onClick={() => ask('Проверь моё понимание на другом примере')}>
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
                    Откроется новое занятие по теме «{linked.title}». Выделение или текущий фрагмент попадёт в
                    черновик. Отправка — вручную.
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
                  disabled={blocked || !question.trim()}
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
                    void explain(a, selected || section.text)
                  }}
                >
                  {model ? 'Разобрать' : 'Подключить ИИ'}
                </button>
              </div>
              <small>
                В OpenAI: {quote ? 'выделение' : 'текущий фрагмент'} ({(quote || section.text).length}{' '}
                знаков), номер, название, вопрос, предмет и цель. Чтобы отправить меньше, выдели отрывок в
                тексте. Предыдущие ответы не отправляются.
              </small>
              {a.history.map((h, i) => (
                <details key={h.at} open={i === 0 && h.index === a.index}>
                  <summary>
                    Фрагмент {h.index + 1} · {h.question}
                  </summary>
                  <blockquote>{h.quote}</blockquote>
                  <button className="link" onClick={() => jump(a, h.index, h.quote, h.offset)}>
                    К этому месту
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
              <button
                className="danger"
                onClick={() => {
                  if (
                    confirm('Убрать статью и её разборы из Forma? Исходный файл останется.') &&
                    save(all.filter((x) => x.id !== a.id))
                  ) {
                    select('')
                    mark('')
                  }
                }}
              >
                Убрать статью
              </button>
            </>
          ) : (
            <>
              {all.map((v) => (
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
                      Продолжить · {v.index + 1} / {v.sections.length} · разборов: {v.history.length}
                    </small>
                  </div>
                  <ChevronRight />
                </button>
              ))}
              <h3>Добавить в «{s.name}»</h3>
              <small>
                Извлечённый текст и разборы сохранятся в профиле, в том числе в переносимой копии. Импорт не
                отправляет статью модели. Используй публичные ссылки без ключей доступа.
              </small>
              <div className="row">
                <input
                  aria-label="Название статьи"
                  className="flex"
                  placeholder="Название · необязательно"
                  maxLength={250}
                  value={title}
                  onChange={(e) => name(e.target.value)}
                />
                <select
                  aria-label="Тема статьи"
                  className="flex"
                  value={step}
                  onChange={(e) => link(e.target.value)}
                >
                  {stepOptions()}
                </select>
              </div>
              <div className="row">
                <input
                  aria-label="Ссылка на статью"
                  className="flex"
                  type="url"
                  maxLength={2048}
                  placeholder="https://… или arXiv"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
                <button className="primary" disabled={!url.trim()} onClick={() => load('link')}>
                  Загрузить
                </button>
                <button className="outline" onClick={() => load('file')}>
                  PDF или текст
                </button>
              </div>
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
