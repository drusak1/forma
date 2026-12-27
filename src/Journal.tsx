import { NoteReview } from './NoteReview.tsx'
import { KnowledgeGraph } from './KnowledgeGraph.tsx'
import { KnowledgeImport } from './KnowledgeImport.tsx'
import { StickSession } from './StickSession.tsx'
import { ConceptInbox, WeeklyEvidence } from './ConceptInbox.tsx'
import { canonical } from './knowledge.ts'
import { DayRatings } from './DayRatings.tsx'
import { OuraDay, type OuraControl } from './Oura.tsx'
import { sleepHours } from './journal.ts'
import { DiaryStatus } from './DiaryStatus.tsx'
import { supported } from './strategy.ts'
import { useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, NotebookPen, RotateCcw } from 'lucide-react'
import {
  local,
  dateText,
  shift,
  monday,
  duration,
  totals,
  minute,
  outcomes,
  split,
  uid,
  type State,
  type Entry,
} from './domain.ts'
import {
  marks,
  cycle,
  success,
  editDay,
  dayLoad,
  priority,
  rate,
  when,
  recall,
  type DiaryDay,
  type Edit,
  type Journal,
  type Mark,
  type Priority,
} from './journal.ts'
import { workload } from './habits.ts'
import { evidenceRows } from './learning.ts'
import { Modal } from './ui.tsx'
import { DraftBuffer } from './DraftBuffer.tsx'

type Common = { db: State; today: string; entries: Entry[]; apply: Edit }
const update = (apply: Edit, change: (j: Journal) => Journal) =>
  apply((d) => ({ ...d, journal: change(d.journal || {}) }))
function Field({
  label,
  value = '',
  hint,
  save,
  limit = 300,
  onDirty,
}: {
  label: string
  value?: string
  hint: string
  save: (s: string) => boolean
  limit?: number
  onDirty?: (v: boolean) => void
}) {
  return (
    <label className="jr-field">
      {label}
      <DraftBuffer value={value} save={save}>
        {(input) => (
          <textarea
            {...input}
            onChange={(e) => {
              onDirty?.(e.target.value !== value)
              input.onChange(e)
            }}
            aria-label={label}
            placeholder={hint}
            rows={limit > 1000 ? 7 : 2}
            maxLength={limit}
          />
        )}
      </DraftBuffer>
    </label>
  )
}
function MarkRow({ db, today, apply, day, entries }: Common & { day: string }) {
  const r = cycle(db, day),
    active = db.journal?.days?.[day]?.habit,
    prior = db.journal?.days?.[shift(day, -1)]?.habit
  if (!r) return null
  const reached = r.subject && (totals(entries, r.subject)[day] || 0) >= r.minutes * minute
  return (
    <div className="jr-habit">
      <small>Главная привычка · {r.minutes} мин</small>
      <h2>{r.cue}</h2>
      <p>
        {!active && day > r.start && prior === 'miss' ? 'После пропуска достаточно минимума. ' : ''}2 мин ·{' '}
        {r.minimum}
      </p>
      {reached && !active && <p>Время набрано. Отметь, если сделал именно это действие.</p>}
      <div className="row">
        {(Object.keys(marks) as Mark[]).map((k) => (
          <button
            type="button"
            className={active === k ? 'primary' : 'outline'}
            key={k}
            aria-pressed={active === k}
            disabled={day > today}
            onClick={() => apply((d) => editDay(d, day, { habit: active === k ? undefined : k }))}
          >
            {marks[k]}
          </button>
        ))}
        {success(active) && <small>✓ Засчитано</small>}
      </div>
    </div>
  )
}
export function DayStart(props: Common & { model: string; open: () => void; habits: () => void }) {
  const { db, today, entries, open, apply } = props,
    [start, begin] = useState(false)
  const d = db.journal?.days?.[today],
    r = cycle(db, today),
    stats = dayLoad(db, today, entries),
    load = workload(db, today, entries),
    queue = recall(db, today),
    item = queue.picked[0],
    left = queue.picked.length
  return (
    <section className="card jr jr-start" aria-label="Мой день">
      <header>
        <div>
          <small>
            Сегодня · {duration(stats.actual)}
            {stats.planned !== undefined && ' из ' + duration(stats.planned * minute)}
          </small>
          <h2>{d?.focus || 'Что сегодня главное?'}</h2>
        </div>
        <button className="outline" onClick={open}>
          <NotebookPen /> {d?.text ? 'Открыть запись' : 'Записать в дневник'}
        </button>
      </header>
      {r ? (
        <MarkRow {...props} day={today} />
      ) : (
        <button className="link" onClick={props.habits}>
          Выбрать привычку из плана →
        </button>
      )}
      {load.over > 0 && (
        <p className="jr-alert">
          Цели и занятия превышают {load.estimatedLimits ? 'ориентир' : 'бюджет'} недели на{' '}
          {duration(load.over * minute)}. Что можно отложить?
        </p>
      )}
      {(item || queue.count > 0) && (
        <div className="row jr-line">
          <RotateCcw />
          <div className="flex">
            <b>
              Повторение · {queue.count} из {queue.count + left}
            </b>
            <p>{item ? `До ${left * 5} мин · ${item.title}` : 'На сегодня достаточно.'}</p>
          </div>
          {item && (
            <button className="outline" disabled={!!db.timer} onClick={() => begin(true)}>
              Вспомнить
            </button>
          )}
        </div>
      )}
      {start && item && (
        <StickSession
          key={today + item.key}
          item={item}
          subject={db.subjects.find((x) => x.id === item.subject)?.name || ''}
          model={props.model}
          close={() => begin(false)}
          finish={(score, ai) => {
            if (local(Date.now()) !== today) {
              begin(false)
              return
            }
            if (apply((d) => rate(d, today, item, score, ai)) && left === 1) begin(false)
          }}
        />
      )}
    </section>
  )
}
function Grid({
  db,
  day,
  today,
  select,
}: {
  db: State
  day: string
  today: string
  select: (d: string) => void
}) {
  const r = cycle(db, day)
  if (!r) return null
  const dates = Array.from({ length: 28 }, (_, i) => shift(r.start, i)),
    rows = dates.filter((x) => x <= today).map((d) => db.journal?.days?.[d]),
    values = rows.flatMap((d) => d?.energy || [])
  return (
    <>
      <div className="jr-grid">
        {dates.map((d) => {
          const m = db.journal?.days?.[d]?.habit
          return (
            <button
              key={d}
              title={dateText(d) + ' · ' + (m ? marks[m] : 'Нет отметки')}
              data-mark={m}
              aria-current={day === d ? 'date' : undefined}
              disabled={d > today}
              onClick={() => select(d)}
            >
              {d.slice(-2)}
            </button>
          )
        })}
      </div>
      <small>
        С {dateText(r.start)} · выполнено {rows.filter((d) => success(d?.habit)).length} · пропусков{' '}
        {rows.filter((d) => d?.habit === 'miss').length} · вне плана{' '}
        {rows.filter((d) => d?.habit === 'skip').length}
        {values.length > 0 &&
          ` · лёгкость ${(values.reduce((a, b) => a + b, 0) / values.length).toFixed(1)}/5`}
      </small>
    </>
  )
}
export function StudyLoad({ db, apply, today, entries }: Common) {
  const j = db.journal || {},
    stats = workload(db, today, entries),
    week = monday(today)
  function change(id: string, patch: Priority) {
    update(apply, (j) => {
      const priorities = { ...j.priorities }
      if (patch.mode === 'focus')
        for (const [k, v] of Object.entries(priorities))
          if (v.mode === 'focus') priorities[k] = { mode: 'active' }
      priorities[id] = patch
      return { ...j, priorities }
    })
  }
  return (
    <>
      <section className="stack card">
        <h2>Учебная нагрузка · текущая неделя</h2>
        <div className="row">
          <b>Факт {duration(stats.used * minute)}</b> · с планом {duration(stats.forecast * minute)} ·{' '}
          {stats.estimatedLimits ? 'ориентир' : 'лимит'} {duration(stats.budget * minute)}
        </div>
        {stats.estimatedLimits && <small>Ориентир по умолчанию — 90 минут в день. Это не твоя цель.</small>}
        <p>
          {stats.over
            ? `Сверх бюджета: ${duration(stats.over * minute)}. Сначала убери одно обязательство.`
            : 'В расчёт входят записанные занятия, будущие слоты и ещё не покрытые цели.'}{' '}
          Время на ДЗ без слотов не учтено. Лимиты меняются в плане недели.
        </p>
        <Field
          key={week}
          label="Одна правка на неделю"
          hint="Забываю → меняю сигнал. Откладываю → упрощаю первый шаг."
          limit={1000}
          value={j.goals?.[week]}
          save={(v) => update(apply, (j) => ({ ...j, goals: { ...j.goals, [week]: v } }))}
        />
      </section>
      <section className="card stack">
        <h2>Какие предметы предлагать на «Сегодня»</h2>
        <p>
          Главный фокус — предлагать первым. Активно — в обычном порядке. «Если есть время» и «Пауза»
          исключают предмет из автоподбора и повторений. Для паузы можно указать дату окончания.
        </p>
        <small>Домашка и запланированные занятия сохраняются.</small>
        {db.subjects
          .filter((s) => !s.archived)
          .map((s) => {
            const p = j.priorities?.[s.id]
            return (
              <div className="jr-controls" key={s.id}>
                <b>{s.name}</b>
                <select
                  aria-label={'Приоритет · ' + s.name}
                  value={priority(db, s.id, today)}
                  onChange={(e) => change(s.id, { mode: e.target.value as Priority['mode'] })}
                >
                  <option value="active">Активно</option>
                  <option value="focus">Главный фокус</option>
                  <option value="extra">Если есть время</option>
                  <option value="pause">Пауза</option>
                </select>
                {priority(db, s.id, today) === 'pause' && (
                  <label>
                    Включительно до
                    <input
                      type="date"
                      min={today}
                      value={p?.until || ''}
                      onChange={(e) => change(s.id, { mode: 'pause', until: e.target.value || undefined })}
                    />
                  </label>
                )}
              </div>
            )
          })}
        {(['labUntil', 'readUntil'] as const).map((k) => (
          <label key={k}>
            Скрыть {k === 'labUntil' ? 'задачу' : 'чтение'} дня по дату включительно
            <input
              type="date"
              min={today}
              value={j[k] || ''}
              onChange={(e) => {
                const value = e.target.value
                update(apply, (x) => ({ ...x, [k]: value || undefined }))
              }}
            />
          </label>
        ))}
      </section>
    </>
  )
}
export function Knowledge(
  props: Common & {
    open: (id: string) => void
    folder: boolean
    practice?: (owner: string, draft: string, step?: string) => void
  },
) {
  const [tab, show] = useState(0)
  return (
    <>
      <div className="km-switch" role="group" aria-label="Вид знаний">
        {['Понятия', 'Ошибки и навыки', 'Граф знаний'].map((label, i) => (
          <button key={i} aria-pressed={tab === i} onClick={() => show(i)}>
            {label}
          </button>
        ))}
      </div>
      <div hidden={tab === 2}>
        <div className="stack">
          <Reference {...props} errorsOnly={tab === 1} />
        </div>
      </div>
      {tab === 2 && <KnowledgeGraph {...props} />}
    </>
  )
}
function Reference({
  db,
  apply,
  today,
  open,
  errorsOnly,
}: Common & { open: (id: string) => void; errorsOnly: boolean }) {
  const [query, search] = useState(''),
    [owner, choose] = useState(''),
    [form, edit] = useState<{ subject: string; chat?: string; term: string; definition: string }>(),
    [error, warn] = useState('')
  const cards = db.journal?.cards || [],
    subjects = db.subjects.filter((s) => !s.archived && (!owner || owner === s.id)),
    matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase())
  const filtered = cards.filter(
    (c) =>
      subjects.some((s) => s.id === c.subject) &&
      matches(c.term + ' ' + (c.section || '') + ' ' + c.definition),
  )
  const evidence = errorsOnly ? subjects.map((s) => ({ s, rows: evidenceRows(db, s) })) : []
  return (
    <>
      <section className="card stack">
        {!errorsOnly && (
          <header>
            <h2>Мои понятия · {filtered.length}</h2>
            <KnowledgeImport db={db} apply={apply} />
            {!form && subjects.length > 0 && (
              <button
                className="outline"
                onClick={() => edit({ subject: subjects[0].id, term: '', definition: '' })}
              >
                Добавить понятие
              </button>
            )}
          </header>
        )}
        <div className="row">
          <input
            className="flex"
            aria-label="Искать по знаниям"
            placeholder={errorsOnly ? 'Навык или ошибка' : 'Название или объяснение'}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className="flex"
            aria-label="Предмет базы знаний"
            value={owner}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Все предметы</option>
            {db.subjects
              .filter((s) => !s.archived)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </div>
        {!errorsOnly && (
          <>
            {db.chats
              .filter(
                (c) =>
                  (!owner || c.subject === owner) &&
                  c.concepts?.length &&
                  matches(c.title + ' ' + c.concepts.map((x) => x.term + ' ' + x.section).join(' ')),
              )
              .map((chat) => (
                <ConceptInbox key={chat.id} chat={chat} db={db} apply={apply} today={today} />
              ))}
            {subjects
              .filter((s) => filtered.some((c) => c.subject === s.id))
              .map((s) => (
                <div key={s.id}>
                  {filtered
                    .filter((c) => c.subject === s.id)
                    .map((c) => (
                      <details key={c.id}>
                        <summary>
                          {s.name} · {c.section && c.section + ' · '}
                          {c.term}
                        </summary>
                        <p className="jr-answer">{c.definition}</p>
                        {c.origin && (
                          <small>
                            {c.origin.source} · «{c.origin.quote}»
                          </small>
                        )}
                        {c.chat && (
                          <button className="link" onClick={() => open(c.chat!)}>
                            К уроку
                          </button>
                        )}
                        <button
                          className="link"
                          onClick={() => {
                            if (confirm('Убрать понятие из базы и повторений?'))
                              update(apply, (j) => ({
                                ...j,
                                cards: j.cards?.filter((k) => k.id !== c.id),
                                connections: j.connections?.filter(
                                  (e) => ![e.from, e.to].includes('concept:' + c.subject + ':' + c.id),
                                ),
                              }))
                          }}
                        >
                          Убрать понятие
                        </button>
                      </details>
                    ))}
                </div>
              ))}
            {!filtered.length && (
              <p>
                {query
                  ? 'Среди сохранённых понятий ничего не найдено.'
                  : 'Здесь появятся понятия, которые ты подтвердишь после урока или добавишь сам.'}
              </p>
            )}
          </>
        )}
      </section>
      {form && (
        <Modal
          title="Новое понятие"
          close={() => {
            edit(undefined)
            warn('')
          }}
        >
          <form
            className="jr stack"
            onSubmit={(e) => {
              e.preventDefault()
              const term = form.term.trim(),
                definition = form.definition.trim()
              if (!term || !definition) return warn('Укажи название и объяснение.')
              if (cards.some((c) => c.subject === form.subject && canonical(c.term) === canonical(term)))
                return warn('Такое понятие уже есть в этом предмете.')
              if (
                update(apply, (j) => ({
                  ...j,
                  cards: [{ ...form, id: uid(), date: today, term, definition }, ...(j.cards || [])],
                }))
              ) {
                edit(undefined)
                warn('')
              }
            }}
          >
            <select
              value={form.subject}
              disabled={!!form.chat}
              onChange={(e) => edit({ ...form, subject: e.target.value })}
            >
              {db.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <label>
              Понятие
              <input
                required
                maxLength={200}
                value={form.term}
                onChange={(e) => edit({ ...form, term: e.target.value })}
              />
            </label>
            <label>
              Суть и свой пример
              <textarea
                required
                rows={6}
                maxLength={4000}
                value={form.definition}
                onChange={(e) => edit({ ...form, definition: e.target.value })}
              />
            </label>
            {error && <p>{error}</p>}
            <button className="primary">Добавить и повторить завтра</button>
          </form>
        </Modal>
      )}
      {errorsOnly && (
        <>
          {!evidence.some(({ rows }) =>
            rows.some((a) => matches(a.skill) || matches((a.error || '') + ' ' + a.skill)),
          ) && <p>{query ? 'Ничего не найдено.' : 'Пока нет попыток для разбора.'}</p>}
          {evidence.map(({ s, rows }) => {
            const skills = Array.from(new Map(rows.map((a) => [a.skill.toLowerCase(), a])).values()).filter(
                (a) => matches(a.skill),
              ),
              errors = rows.filter((a) => a.error && matches(a.error + ' ' + a.skill))
            if (!errors.length && !skills.length) return null
            return (
              <section className="card stack" key={s.id}>
                <header>
                  <h2>{s.name}</h2>
                  <small>Не исправлено: {errors.filter((a) => !a.fixed).length}</small>
                </header>
                <details open={!!query && !!errors.length}>
                  <summary>Журнал ошибок · {errors.length}</summary>
                  {errors.map((a) => (
                    <div className="jr-line" key={a.id}>
                      <small>
                        {a.date} · {a.fixed ? 'Исправлено' : a.skill}
                      </small>
                      <p>{a.error}</p>
                      <button className="link" onClick={() => open(a.chat)}>
                        Посмотреть попытку
                      </button>
                    </div>
                  ))}
                </details>
                <details>
                  <summary>Навыки из уроков · {skills.length}</summary>
                  {skills.map((a) => (
                    <div className="row jr-line" key={a.id}>
                      <span className="flex">{a.skill}</span>
                      <button
                        className="link"
                        onClick={() => edit({ subject: s.id, term: a.skill, chat: a.chat, definition: '' })}
                      >
                        В базу знаний
                      </button>
                    </div>
                  ))}
                </details>
              </section>
            )
          })}
          {!query && evidence.some((x) => x.rows.length) && (
            <details className="card">
              <summary>Итоги практики за неделю</summary>
              <WeeklyEvidence db={db} today={today} open={open} owner={owner} />
            </details>
          )}
        </>
      )}
    </>
  )
}
export function JournalPage(
  props: Common & {
    open: (id: string) => void
    folder: boolean
    habits: () => void
    initialDay?: string
    oura: OuraControl
  },
) {
  const { db, apply, today, entries, open, folder } = props,
    [tab, setTab] = useState(0),
    [dirty, markDirty] = useState(false),
    [chosen, select] = useState(props.initialDay || ''),
    day = chosen || today,
    days = db.journal?.days || {},
    d = days[day] || {},
    r = cycle(db, day),
    stats = dayLoad(db, day, entries)
  const save = (patch: DiaryDay) => {
      const ok = apply((db) => editDay(db, day, patch))
      if (ok) markDirty(false)
      return ok
    },
    rows = entries.flatMap(split).filter((e) => e.date === day),
    lessons = db.chats.filter(
      (c) =>
        !c.archived &&
        (c.messages.length || c.outcome !== undefined) &&
        (when(c) === day || rows.some((e) => e.chat === c.id)),
    )
  const times = totals(entries),
    dates = Array.from(
      new Set([
        ...Object.keys(days),
        ...db.chats.filter((c) => c.messages.length).map(when),
        ...Object.keys(totals(entries)),
        ...(db.journal?.ratings || []).map((r) => r.date),
      ]),
    )
      .sort()
      .reverse()
  let panel: ReactNode
  if (tab === 1)
    panel = (
      <section className="card stack">
        <h2>Все дни</h2>
        {!dates.length && <p>Первая запись появится здесь.</p>}
        {dates.map((t) => (
          <button
            key={t}
            className="row jr-line"
            onClick={() => {
              select(t)
              setTab(0)
            }}
          >
            <b>{t}</b>
            <span className="flex">
              {days[t]?.focus || days[t]?.text?.slice(0, 70) || (days[t]?.oura ? 'Сводка Oura' : '')}
            </span>
            <small>
              {days[t]?.mood && 'Настроение ' + days[t].mood + '/5 · '}
              {days[t]?.vitality && 'Энергия ' + days[t].vitality + '/5 · '}
              {days[t]?.habit ? marks[days[t].habit!] + ' · ' : ''}
              {duration(times[t] || 0)}
            </small>
          </button>
        ))}
      </section>
    )
  else
    panel = (
      <>
        <section className="card stack" key={day}>
          <header>
            <div className="row">
              <button className="icon" title="Вчера относительно даты" onClick={() => select(shift(day, -1))}>
                <ArrowLeft />
              </button>
              <input
                aria-label="День дневника"
                type="date"
                value={day}
                max={today}
                onChange={(e) => {
                  if (e.target.value && e.target.value <= today) select(e.target.value)
                }}
              />
              <button
                className="icon"
                title="На день вперёд"
                disabled={day >= today}
                onClick={() => select(shift(day, 1))}
              >
                <ArrowRight />
              </button>
              {chosen && (
                <button className="link" onClick={() => select('')}>
                  К сегодняшней дате
                </button>
              )}
            </div>
            <b>Учёба · {duration(stats.actual)}</b>
          </header>
          <DiaryStatus key={day} day={day} folder={folder} entry={days[day]} dirty={dirty} />
          {folder && !dirty && <NoteReview id={day} apply={apply} diary />}
          <OuraDay day={day} days={days} entry={d} control={props.oura} today={day === today} />
          <DayRatings day={day} days={days} save={save} />
          {days[shift(day, -1)]?.tomorrow && <p>Со вчера: {days[shift(day, -1)]?.tomorrow}</p>}
          <Field
            onDirty={markDirty}
            label="Главное на день"
            hint="Одно дело, которое сделает день удачным"
            value={d.focus}
            save={(focus) => save({ focus })}
          />
          {r ? (
            <>
              <MarkRow {...props} day={day} />
              <div className="row">
                <span>Насколько легко было начать?</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    className={d.energy === n ? 'primary' : 'outline'}
                    aria-pressed={d.energy === n}
                    onClick={() => save({ energy: d.energy === n ? undefined : n })}
                    key={n}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <Grid db={db} today={today} day={day} select={select} />
            </>
          ) : (
            day === today && (
              <button className="link" onClick={props.habits}>
                Выбрать привычку в «Планах» →
              </button>
            )
          )}
          <Field
            onDirty={markDirty}
            label="Дневник"
            hint="Что случилось? Что получилось, а что мешало? Здесь можно писать не только об учёбе."
            limit={30000}
            value={d.text}
            save={(text) => save({ text })}
          />
          <div className="jr-habit plan-evening" key={day}>
            <h2>Вечерний итог</h2>
            {supported(db.journal || {}, day).map((r) => (
              <div className="row" key={r.start}>
                <b>{r.cue}</b>
                {[true, false].map((flag) => (
                  <button
                    key={String(flag)}
                    aria-pressed={d.maintenance?.[r.start] === flag}
                    className={d.maintenance?.[r.start] === flag ? 'primary' : 'outline'}
                    onClick={() => {
                      const a = { ...d.maintenance }
                      if (a[r.start] === flag) delete a[r.start]
                      else a[r.start] = flag
                      save({ maintenance: a })
                    }}
                  >
                    {flag ? 'Да' : 'Нет'}
                  </button>
                ))}
              </div>
            ))}
            <Field
              onDirty={markDirty}
              label="Что получилось или за что благодарен"
              hint="Достаточно одной строки"
              value={d.gratitude}
              limit={500}
              save={(gratitude) => save({ gratitude })}
            />
            <label>
              Сон, часов · {d.oura?.sleep ? 'ручное уточнение' : 'заполни утром вручную'}
              <input
                type="number"
                min="0"
                max="24"
                step="any"
                placeholder={d.oura?.sleep ? (d.oura.sleep / 3600).toFixed(2) : undefined}
                defaultValue={d.sleep ?? ''}
                onBlur={(e) => {
                  if (e.target.validity.valid) {
                    const sleep = e.target.value === '' ? undefined : +e.target.value
                    if (d.sleep !== sleep) save({ sleep })
                  } else e.target.reportValidity()
                }}
              />
            </label>
            <small>
              За 7 дней: ночей от 7 ч —{' '}
              {
                Array.from({ length: 7 }, (_, i) => sleepHours(days[shift(day, -i)])).filter(
                  (n) => n !== undefined && n >= 7,
                ).length
              }{' '}
              · с записью —{' '}
              {
                Array.from({ length: 7 }, (_, i) => sleepHours(days[shift(day, -i)])).filter(
                  (n) => n !== undefined,
                ).length
              }
              .
            </small>
          </div>
          <Field
            onDirty={markDirty}
            label="Первый шаг завтра"
            hint="С чего начну за две минуты?"
            value={d.tomorrow}
            save={(tomorrow) => save({ tomorrow })}
          />
          <small>
            «Первый шаг завтра» появится в начале следующей записи. Текст дневника не включается в сводку для
            ИИ.
          </small>
        </section>
        <section className="card stack">
          <h2>Лента дня</h2>
          {!lessons.length && !rows.length && <p>Занятий пока нет.</p>}
          {lessons.map((c) => (
            <div key={c.id} className="jr-line">
              <button className="link" onClick={() => open(c.id)}>
                {c.title}
              </button>
              <small>
                {c.outcome === undefined ? 'В процессе' : outcomes[c.outcome]} ·{' '}
                {duration(rows.filter((e) => e.chat === c.id).reduce((a, e) => a + e.ms, 0))}
              </small>
              {when(c) === day && c.summary && <p>{c.summary}</p>}
            </div>
          ))}
          {rows
            .filter((e) => !lessons.some((c) => c.id === e.chat))
            .map((e) => (
              <p key={e.id}>
                {e.text} · {duration(e.ms)}
              </p>
            ))}
          {db.journal?.ratings
            ?.filter((x) => x.date === day)
            .map((x) => (
              <p key={x.key}>
                Вспоминание · {['Не вспомнил', 'С опорой', 'Сам'][x.score]} → {x.next}
              </p>
            ))}
        </section>
      </>
    )
  return (
    <div className="stack jr">
      <header>
        <h1>Дневник</h1>
      </header>
      <div className="row">
        {['День', 'История дней'].map((t, i) => (
          <button className={tab === i ? 'primary' : 'outline'} key={t} onClick={() => setTab(i)}>
            {t}
          </button>
        ))}
      </div>
      {panel}
    </div>
  )
}
