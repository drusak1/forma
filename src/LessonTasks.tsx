import { useEffect, useState } from 'react'
import { action } from './platform.ts'
import type { Subject } from './domain.ts'
import { matchesLesson, type LessonTask, type DzDraft } from './lessonDz.ts'
export function LessonTasks({
  course,
  draft,
  save,
}: {
  course: Subject
  draft: DzDraft
  save: (groups: LessonTask[], due: string) => void
}) {
  const [rows, load] = useState<LessonTask[]>(),
    [error, warn] = useState(''),
    [due, date] = useState(draft.due),
    [filter, search] = useState(draft.filter),
    [chosen, pick] = useState<string[]>([])
  useEffect(() => {
    let stale = false
    void action('homework-lessons', { op: 'list', subject: course.id }).then((r) => {
      if (stale) return
      if (!r.lessonTasks) warn(r.error || 'Не удалось проверить материалы.')
      else load(r.lessonTasks)
    })
    return () => {
      stale = true
    }
  }, [course.id])
  if (error) return <small role="alert">{error}</small>
  if (!rows) return <small>Проверяю файлы в материалах уроков…</small>
  if (!rows.length)
    return (
      <small>
        В этом предмете пока нет PDF, MD или TXT с ролью «Практика». Добавь задачники в материалы тем или
        прикрепи файл к обычному заданию.
      </small>
    )
  const filtered = rows
      .map((r) => ({ ...r, links: r.links.filter((t) => matchesLesson(r, t, filter)) }))
      .filter((r) => r.links.length),
    links = filtered.flatMap((r) => r.links),
    available = links.filter((t) => t.available && !t.assigned),
    selected = filtered
      .map((r) => ({
        ...r,
        links: r.links.filter((t) => chosen.includes(t.item) && t.available && !t.assigned),
      }))
      .filter((r) => r.links.length)
  const missing = (course.steps || []).flatMap((t, i) =>
    !links.some((l) => l.step === t.id) &&
    (!filter ||
      (/^[\d\s,–—-]+$/.test(filter) &&
        matchesLesson(rows[0], { ...rows[0].links[0], number: i + 1 }, filter)))
      ? [i + 1]
      : [],
  )
  return (
    <>
      <strong>Задачники из материалов уроков</strong>
      {draft.ambiguous && (
        <b>
          Это номера уроков или задач? Пока ничего не выбрано. Для уроков введи диапазон в фильтре; для
          номеров задач уточни их в карточке конкретного задания.
        </b>
      )}
      <small>
        Прикреплю только материалы практики без решений. Пронумерованные задачи соберу в чек-листы. Без ИИ
        сохраняю привязки листка, с ИИ распределяю упражнения между выбранными уроками раздела.
      </small>
      <div className="row">
        <label>
          Номера уроков или название файла
          <input
            value={filter}
            placeholder="Например, 10–15 или Seminar6"
            onChange={(e) => {
              search(e.target.value)
              pick([])
            }}
          />
        </label>
        <label>
          Срок
          <input type="date" value={due} onChange={(e) => date(e.target.value)} />
        </label>
      </div>
      <small>
        Найдено тем: {new Set(links.map((t) => t.step)).size} · уже назначено:{' '}
        {links.filter((t) => t.assigned).length} · недоступно: {links.filter((t) => !t.available).length}
      </small>
      {!!missing.length && <small>Без файлов практики: {missing.join(', ')}</small>}
      {!links.length && <small>Нет совпадений. Проверь номера или очисти фильтр.</small>}
      <div className="row">
        <button
          className="link"
          disabled={!available.length}
          onClick={() => pick(available.map((t) => t.item))}
        >
          Выбрать доступные
        </button>
        <button className="link" onClick={() => pick([])}>
          Снять все
        </button>
      </div>
      <div className="bot-files">
        {filtered.map((r) => (
          <div key={r.links[0].item} className="dz-group">
            <b>{r.label}</b>
            {r.links.map((t) => (
              <label key={t.item} className="row">
                <input
                  type="checkbox"
                  disabled={!t.available || t.assigned}
                  checked={chosen.includes(t.item)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...chosen, t.item] : chosen.filter((id) => id !== t.item))
                  }
                />
                <span className="flex">
                  Урок {t.number} · {t.title}
                  {t.assigned ? ' · уже назначено' : !t.available ? ' · проверь файл' : ''}
                  {t.theory && <small>К материалу: {t.theory}</small>}
                </span>
              </label>
            ))}
          </div>
        ))}
      </div>
      {selected.length > 80 && <small>За раз можно добавить до 80 заданий.</small>}
      <button
        className="primary"
        disabled={!selected.length || selected.length > 80}
        onClick={() => save(selected, due)}
      >
        Добавить ДЗ · {selected.length}
      </button>
    </>
  )
}
