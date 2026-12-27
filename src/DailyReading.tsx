import { useState } from 'react'
import { BookOpen, ArrowUpRight, Check } from 'lucide-react'
import { drawReading, readingById } from './dailyReads.ts'
import { caseById, catalogueUrl, focusFor } from './evidentlyCases.ts'
import { useDaily } from './useDaily.ts'
import { Modal } from './ui.tsx'
import { DraftBuffer } from './DraftBuffer.tsx'
import { action } from './platform.ts'
import { dateText } from './domain.ts'

export function DailyReading({ today, labId }: { today: string; labId: string }) {
  const { journal, opened, open, error, load, update } = useDaily('dailyReads', today, (day, rows) =>
    drawReading(day, rows, labId),
  )
  const [linkError, setLinkError] = useState('')
  const daily = journal[today],
    pick = readingById.get(daily?.id),
    featured = caseById.get(daily?.caseId ?? ''),
    row = journal[opened],
    story = readingById.get(row?.id),
    study = caseById.get(row?.caseId ?? '')
  const dates = Object.keys(journal)
    .filter((day) => readingById.has(journal[day].id))
    .sort()
    .reverse()
  function select(day: string) {
    setLinkError('')
    open(day)
  }
  async function visit(url: string) {
    const result = await action('link', url)
    setLinkError(result.error || '')
  }
  if (!daily || !pick)
    return error ? (
      <button className="link" onClick={() => load(today)}>
        {error} Повторить
      </button>
    ) : null
  return (
    <>
      <button type="button" className="daily-reading" onClick={() => select(today)}>
        <span className="daily-mark">{daily.checked.length === 2 ? <Check /> : <BookOpen />}</span>
        <span className="flex">
          <small>
            Чтение дня · Evidently
            {featured ? ` · ${featured.company} · ${featured.year}` : ' · ML System Design'}
          </small>
          <strong>{featured?.title ?? pick.title}</strong>
          {featured && <small>+ {pick.title}</small>}
        </span>
        <span className="daily-count">
          {daily.checked.length === 2 ? 'Готово' : `${daily.checked.length} / 2`}
        </span>
      </button>
      {row && story && (
        <Modal title="Чтение дня" close={() => select('')}>
          <section className="daily-body" key={opened}>
            {dates.length > 1 && (
              <label>
                Архив чтения
                <select value={opened} aria-label="Архив чтения" onChange={(e) => select(e.target.value)}>
                  {dates.map((day) => (
                    <option key={day} value={day}>
                      {day === today
                        ? 'Сегодня'
                        : dateText(day, { day: 'numeric', month: 'short', year: 'numeric' })}{' '}
                      ·{' '}
                      {caseById.get(journal[day].caseId ?? '')?.title ??
                        readingById.get(journal[day].id)?.title}{' '}
                      · {journal[day].checked.length}/2
                    </option>
                  ))}
                </select>
              </label>
            )}
            {[
              {
                tag: `Мини-статья · ${story.area} · ~1 мин`,
                title: story.title,
                body: story.body,
                url: story.source,
                source: 'Evidently',
                mark: 'Мини-статья прочитана',
              },
              {
                tag: study
                  ? `ML System Design · ${study.company} · ${study.year} · ${study.tech}`
                  : 'ML System Design · на что обратить внимание',
                title: study?.title ?? story.caseTitle,
                body: study ? focusFor(study) : story.question,
                url: study?.url ?? story.url,
                source: study?.company ?? story.publisher,
                mark: 'Статья по ML System Design прочитана',
              },
            ].map((item, i) => (
              <article key={item.url} className="daily-piece">
                <small>{item.tag}</small>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
                <div className="row">
                  <button className="link" title={item.url} onClick={() => void visit(item.url)}>
                    {i === 0 ? 'Подробнее' : 'Читать статью'} · {item.source}
                    <ArrowUpRight size={15} />
                  </button>
                  <label className="row">
                    <input
                      type="checkbox"
                      aria-label={item.mark}
                      checked={row.checked.includes(i)}
                      onChange={(e) =>
                        update(opened, {
                          checked: e.target.checked
                            ? [...row.checked, i]
                            : row.checked.filter((n) => n !== i),
                        })
                      }
                    />
                    Прочитано
                  </label>
                </div>
              </article>
            ))}
            {study && (
              <button
                className="link daily-catalogue"
                title={catalogueUrl}
                onClick={() => void visit(catalogueUrl)}
              >
                Каталог Evidently · в Forma {caseById.size} материалов <ArrowUpRight size={14} />
              </button>
            )}
            {linkError && <p role="alert">{linkError}</p>}
            <DraftBuffer value={row.note} save={(note) => update(opened, { note })}>
              {(input) => (
                <label>
                  Мысль на будущее
                  <textarea
                    {...input}
                    rows={2}
                    placeholder="Что пригодится в моём проекте?"
                    maxLength={3000}
                  />
                </label>
              )}
            </DraftBuffer>
            {error && <p role="alert">{error}</p>}
            <small>Заметка и отметки остаются на этом Mac. Оригиналы открываются в браузере.</small>
          </section>
        </Modal>
      )}
    </>
  )
}
