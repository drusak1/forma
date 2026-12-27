import { NoteReview } from './NoteReview.tsx'
import { useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { uid, shift, dateText, type State } from './domain.ts'
import { cycle, periodKey, type Edit } from './journal.ts'
import {
  carry,
  decideCycle,
  dueReview,
  following,
  kinds,
  progress,
  supported,
  type Milestone,
  type Strategy,
  type Objective,
} from './strategy.ts'
import { facts, weeks } from '../desktop/plan-facts.mjs'
import { DraftBuffer } from './DraftBuffer.tsx'
import { HabitChoices } from './HabitChoices.tsx'
import { StudyLoad } from './Journal.tsx'
import { Wishlist } from './Wishlist.tsx'
import './plans.css'

type Props = { db: State; today: string; apply: Edit; folder?: boolean }
const months = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]
const monthKey = (year: string, i: number) => year + '-' + String(i + 1).padStart(2, '0')
const short = (day: string) => dateText(day, { day: 'numeric', month: 'short' })
const write = (apply: Edit, change: (s: Strategy) => Strategy) =>
  apply((d) => ({ ...d, journal: { ...d.journal, strategy: change(d.journal?.strategy || {}) } }))
const areaOptions = (s: Strategy | undefined, year: string) =>
  Array.from(
    new Set([
      ...(s?.areas?.[year] || '')
        .split('\n')
        .map((l) => l.split(':')[0].trim())
        .filter((v) => v && v.length <= 80),
      ...(s?.goals || []).flatMap((g) =>
        g.period.startsWith(year) && g.area && !g.archived ? [g.area] : [],
      ),
    ]),
  )
const checkClass = 'plan-check'
function Note({
  label,
  value,
  save,
  limit = 1000,
  hint,
}: {
  label: string
  value?: string
  save: (v: string) => boolean
  limit?: number
  hint?: string
}) {
  return (
    <label className="jr-field">
      {label}
      <DraftBuffer value={value || ''} save={save}>
        {(input) => (
          <textarea
            {...input}
            aria-label={label}
            rows={Math.min(10, Math.max(2, value?.split('\n').length || 2))}
            placeholder={hint}
            maxLength={limit}
          />
        )}
      </DraftBuffer>
    </label>
  )
}
function PlanNotes({ period, strategy, apply }: { period: string; strategy?: Strategy; apply: Edit }) {
  const text = strategy?.notes?.[period]
  return (
    <details key={period} className="plan-notes">
      <summary>Заметки к плану · {period}</summary>
      <Note
        label="Правила и ориентиры"
        value={text}
        limit={16000}
        hint="Пример недели, правила, запасной вариант…"
        save={(v) => write(apply, (s) => ({ ...s, notes: { ...s.notes, [period]: v } }))}
      />
      <small>Автосохранение. Не создаёт событий в календаре и не включается в сводку для ИИ.</small>
    </details>
  )
}
function ObjectiveForm({
  db,
  goal,
  period,
  submit,
  cancel,
}: {
  db: State
  goal?: Objective
  period: string
  submit: (o: Objective) => void
  cancel: () => void
}) {
  const [kind, pick] = useState<keyof typeof kinds>(goal?.kind || 'lessons'),
    [error, warn] = useState(''),
    auto = ['lessons', 'days', 'minutes'].includes(kind),
    custom = kind === 'count' || kind === 'level',
    fixed = kind === 'check' || kind === 'result'
  return (
    <form
      className="stack jr-habit"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget),
          v = (k: string) => String(f.get(k) || '').trim(),
          title = v('title'),
          lines = v('steps')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
        if (!title) return warn('Укажи название.')
        if (
          kind === 'check' &&
          (!lines.length ||
            lines.length > 100 ||
            lines.some((x) => x.length > 300) ||
            new Set(lines).size !== lines.length)
        )
          return warn('Нужно от 1 до 100 разных пунктов, до 300 знаков каждый.')
        if (goal?.steps?.some((x) => x.done && !lines.includes(x.text)))
          return warn('Выполненные пункты нельзя удалять. Сначала сними отметку.')
        const steps =
          kind === 'check'
            ? lines.map((text) => goal?.steps?.find((x) => x.text === text) || { text })
            : undefined
        submit({
          ...goal,
          id: goal?.id || uid(),
          period,
          title,
          area: v('area') || undefined,
          kind,
          steps,
          target: steps?.length ?? (fixed ? 1 : +v('target')),
          unit: custom
            ? v('unit')
            : (
                {
                  lessons: 'ур.',
                  habit: 'дн.',
                  days: 'дн.',
                  minutes: 'мин',
                  check: 'п.',
                  result: '',
                } as Record<string, string>
              )[kind],
          subject: auto ? v('subject') || undefined : undefined,
          weekly: v('weekly') ? +v('weekly') : undefined,
          down: kind === 'level' && !!v('down'),
          shared: !!v('shared'),
        })
      }}
    >
      <label>
        Название цели
        <input name="title" defaultValue={goal?.title} maxLength={180} required />
      </label>
      <div className="plan-fields">
        <label>
          Показатель
          <select value={kind} disabled={!!goal} onChange={(e) => pick(e.target.value as typeof kind)}>
            {Object.entries(kinds).map(([v, k]) => (
              <option key={v} value={v}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label>
          Сфера года
          <input
            name="area"
            list="plan-areas"
            placeholder="Необязательно"
            defaultValue={goal?.area}
            maxLength={80}
          />
          <datalist id="plan-areas">
            {areaOptions(db.journal?.strategy, period.slice(0, 4)).map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </label>
        {auto && (
          <label>
            Предмет
            <select name="subject" defaultValue={goal?.subject || ''}>
              <option value="">Все предметы</option>
              {db.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!fixed && (
          <label>
            Цель на квартал
            <input
              name="target"
              type="number"
              min={custom ? '0.01' : '1'}
              step={custom ? '0.01' : '1'}
              required
              defaultValue={goal?.target}
            />
          </label>
        )}
        {custom && (
          <label>
            Единица
            <input
              name="unit"
              maxLength={30}
              defaultValue={goal?.unit}
              placeholder="задач, кг, zł…"
              required
            />
          </label>
        )}
        {!['result', 'level'].includes(kind) && (
          <label>
            Минимум в неделю
            <input
              type="number"
              min="0.01"
              step="0.01"
              name="weekly"
              placeholder="Необязательно"
              defaultValue={goal?.weekly}
            />
          </label>
        )}
      </div>
      {kind === 'level' && (
        <label className={checkClass}>
          <input type="checkbox" name="down" defaultChecked={goal?.down} />
          Цель достигнута при значении не выше указанного
        </label>
      )}
      {kind === 'check' && (
        <label>
          Пункты, каждый с новой строки
          <textarea
            rows={5}
            name="steps"
            required
            defaultValue={goal?.steps?.map((x) => x.text).join('\n')}
          />
        </label>
      )}
      <label className={checkClass}>
        <input name="shared" type="checkbox" defaultChecked={goal?.shared} />
        Учитывать в ИИ-планировании: название, единица, цель и факт
      </label>
      {error && <small role="alert">{error}</small>}
      <div className="row">
        <button className="primary">Сохранить цель</button>
        <button type="button" className="outline" onClick={cancel}>
          Отмена
        </button>
      </div>
    </form>
  )
}
function Quarter({ db, today, apply, period, weekly }: { period: string; weekly: boolean } & Props) {
  const j = db.journal,
    s = j?.strategy,
    all = s?.goals || [],
    list = all.filter((o) => o.period === period && !o.archived),
    archived = all.filter((o) => o.period === period && o.archived),
    spans = weeks(period),
    start = spans[0].from,
    end = spans.at(-1)!.to,
    limit = today < end ? today : end
  const [editing, edit] = useState(''),
    [selected, select] = useState(''),
    [chosenDate, setDate] = useState(''),
    date = chosenDate || limit,
    [expanded, expand] = useState('')
  const patch = (fn: (all: Objective[]) => Objective[]) =>
      write(apply, (s) => ({ ...s, goals: fn(s.goals || []) })),
    update = (o: Objective, d: Partial<Objective>) =>
      patch((list) => list.map((x) => (x.id === o.id ? { ...x, ...d } : x)))
  const stats = list.map((g) => facts(db, g, today)),
    idx = Math.max(
      0,
      spans.findIndex((w) => (selected ? w.from === selected : w.from <= limit && w.to >= limit)),
    ),
    week = spans[idx],
    key = weekly ? period + '-' + week.from : period
  const reflection = (
    <Note
      key={key}
      label={weekly ? 'Обзор недели' : 'Итоги квартала'}
      value={s?.retros?.[key]}
      limit={4000}
      hint="Что получилось? Что мешало? Что изменить или отложить?"
      save={(v) => write(apply, (s) => ({ ...s, retros: { ...s.retros, [key]: v } }))}
    />
  )
  if (weekly)
    return (
      <section className="stack card">
        <h2>План и факт по неделям</h2>
        <PlanNotes period={period} strategy={s} apply={apply} />
        <small>
          Понедельник — воскресенье в пределах квартала. Минимум — ориентир для полной недели. Нажми даты,
          чтобы открыть обзор.
        </small>
        {!list.length ? (
          <p>Сначала добавь цель в разделе «Квартал».</p>
        ) : (
          <div className="plan-scroll">
            <table>
              <thead>
                <tr>
                  <th>Период</th>
                  {list.map((g) => (
                    <th key={g.id}>
                      {g.title}
                      <br />
                      <small>
                        {g.weekly ? 'от ' + g.weekly + ' ' : ''}
                        {g.unit}
                      </small>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {spans.map((w, i) => (
                  <tr key={w.from} aria-selected={idx === i}>
                    <th>
                      <button onClick={() => select(w.from)} className="link">
                        {short(w.from)} — {short(w.to)}
                      </button>
                    </th>
                    {list.map((g, n) => {
                      const a = stats[n].rows[i].actual
                      return (
                        <td key={g.id}>
                          {a ?? '—'}
                          {a !== null && g.weekly && shift(w.from, 6) === w.to
                            ? ` / ${g.weekly}${a >= g.weekly ? ' ✓' : ''}`
                            : ''}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row">
          <b>
            {short(week.from)} — {short(week.to)}
          </b>
        </div>
        {!list.length && (
          <select aria-label="Неделя обзора" value={week.from} onChange={(e) => select(e.target.value)}>
            {spans.map((w) => (
              <option value={w.from} key={w.from}>
                {short(w.from)} — {short(w.to)}
              </option>
            ))}
          </select>
        )}
        {reflection}
      </section>
    )
  return (
    <>
      <section className="card stack">
        <Note
          label="Фокус квартала"
          hint="Какой результат важнее всего?"
          value={j?.goals?.[period]}
          save={(v) =>
            apply((d) => ({ ...d, journal: { ...d.journal, goals: { ...d.journal?.goals, [period]: v } } }))
          }
        />
        <PlanNotes period={period} strategy={s} apply={apply} />
        <div className="row">
          <h2>
            Цели · {stats.filter((f) => f.complete).length}/{list.length}
          </h2>
          <button className="outline" onClick={() => edit('+')}>
            Добавить цель
          </button>
        </div>
        {!list.length && !editing && <p>Целей пока нет. Новая цель не создаёт занятий и дедлайнов.</p>}
        {editing && (
          <ObjectiveForm
            key={editing}
            period={period}
            db={db}
            goal={list.find((g) => g.id === editing)}
            cancel={() => edit('')}
            submit={(g) => {
              if (patch((a) => (editing === '+' ? [...a, g] : a.map((x) => (x.id === g.id ? g : x)))))
                edit('')
            }}
          />
        )}
        {list.map((g, i) => {
          const { actual, complete } = stats[i],
            open = expanded === g.id,
            manual = ['count', 'level', 'result', 'check'].includes(g.kind),
            val = g.values?.[date],
            move = all.find((x) => x.from === g.id)
          return (
            <div key={g.id} className="stack jr-line">
              <button className="plan-title" aria-expanded={open} onClick={() => expand(open ? '' : g.id)}>
                <b>
                  {complete ? '✓ ' : ''}
                  {g.title}
                </b>
                <span>
                  {today < start ? '—' : (actual ?? '—')} / {g.down ? '≤ ' : ''}
                  {g.target} {g.unit} {open ? '▴' : '▾'}
                </span>
              </button>
              {g.kind !== 'level' && <progress value={actual ?? 0} max={g.target} />}
              <small>
                {kinds[g.kind]} · {manual ? 'вручную' : 'автоматически'}{' '}
                {g.subject && '· ' + (db.subjects.find((x) => x.id === g.subject)?.name || 'Архив')}{' '}
                {g.shared ? '· доступно ИИ' : ''}
              </small>
              {open && (
                <>
                  {manual &&
                    (today < start ? (
                      <>
                        {g.kind === 'check' &&
                          g.steps?.map((t, n) => (
                            <span key={n}>
                              {n + 1}. {t.text}
                            </span>
                          ))}
                        <small>Факт можно будет отметить с {short(start)}.</small>
                      </>
                    ) : (
                      <>
                        <label>
                          Дата факта
                          <input
                            type="date"
                            min={start}
                            max={limit}
                            value={date}
                            onChange={(e) => {
                              const d = e.target.value
                              if (d >= start && d <= limit) setDate(d)
                            }}
                          />
                        </label>
                        {g.kind === 'check' ? (
                          g.steps?.map((t, n) => (
                            <label key={n} className={checkClass}>
                              <input
                                type="checkbox"
                                checked={!!t.done}
                                onChange={() =>
                                  update(g, {
                                    steps: g.steps?.map((x, k) =>
                                      k === n ? { ...x, done: t.done ? undefined : date } : x,
                                    ),
                                  })
                                }
                              />
                              {t.text} {t.done && '· ' + short(t.done)}
                            </label>
                          ))
                        ) : g.kind === 'result' ? (
                          <button
                            className="outline"
                            onClick={() => update(g, { values: complete ? {} : { [date]: 1 } })}
                          >
                            {complete ? 'Снять отметку' : 'Результат достигнут'}
                          </button>
                        ) : (
                          <>
                            <form
                              key={date + ':' + val}
                              className="row"
                              onSubmit={(e) => {
                                e.preventDefault()
                                update(g, {
                                  values: {
                                    ...g.values,
                                    [date]: Number(new FormData(e.currentTarget).get('value')),
                                  },
                                })
                              }}
                            >
                              <label>
                                {g.kind === 'count' ? 'Всего за день' : 'Замер за день'}
                                <input
                                  name="value"
                                  defaultValue={val}
                                  required
                                  type="number"
                                  min="0"
                                  step="0.01"
                                />
                              </label>
                              <button className="outline">Записать</button>
                              {val !== undefined && (
                                <button
                                  type="button"
                                  className="link"
                                  onClick={() => {
                                    const values = { ...g.values }
                                    delete values[date]
                                    update(g, { values })
                                  }}
                                >
                                  Убрать запись
                                </button>
                              )}
                            </form>
                            <small>
                              {Object.entries(g.values || {})
                                .sort()
                                .map(([d, n]) => short(d) + ': ' + n)
                                .join(' · ')}
                            </small>
                          </>
                        )}
                      </>
                    ))}
                  <div className="row">
                    <button className="link" onClick={() => edit(g.id)}>
                      Изменить цель
                    </button>
                    <button
                      className="link"
                      onClick={() => {
                        update(g, { archived: true, shared: false })
                        edit('')
                      }}
                    >
                      В архив
                    </button>
                    {move ? (
                      <small>Продолжение в {move.period}</small>
                    ) : (
                      !complete && (
                        <button
                          className="outline"
                          onClick={() => {
                            const copy = carry(g)
                            if (copy) patch((a) => (a.some((x) => x.from === g.id) ? a : [...a, copy]))
                          }}
                        >
                          Продолжить в {following(period)}
                        </button>
                      )
                    )}
                  </div>
                  {!complete && !move && (
                    <small>
                      Текущий квартал сохранится. В следующий перейдут незакрытые пункты или та же цель с
                      новым счётчиком.
                    </small>
                  )}
                </>
              )}
            </div>
          )
        })}
        {!!archived.length && (
          <details>
            <summary>Архив · {archived.length}</summary>
            {archived.map((g) => (
              <button className="link" key={g.id} onClick={() => update(g, { archived: false })}>
                Вернуть · {g.title}
              </button>
            ))}
          </details>
        )}
      </section>
      <section className="card stack">{reflection}</section>
    </>
  )
}
export function CycleReview({ db, apply, today }: Props) {
  const r = dueReview(db, today)
  if (!r || cycle(db, today)) return null
  const p = progress(db.journal || {}, r)
  return (
    <form
      key={r.start}
      className="stack jr-habit"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        apply((d) =>
          decideCycle(d, r, today, f.get('decision') as 'keep' | 'stop' | 'repeat', String(f.get('note'))),
        )
      }}
    >
      <h2>Итоги 28 дней</h2>
      <b>{r.cue}</b>
      <small>
        Выполнено: {p.wins} · пропусков: {p.miss} · лёгкость старта: {p.ease}
      </small>
      <label>
        Что изменилось и есть ли польза?
        <textarea name="note" maxLength={1000} />
      </label>
      <select name="decision" aria-label="Решение по привычке" required defaultValue="">
        <option value="" disabled>
          Что дальше?
        </option>
        <option value="keep">Поддерживать</option>
        <option value="repeat">Ещё 28 дней с сегодняшнего дня</option>
        <option value="stop">Завершить</option>
      </select>
      <button className="primary">Записать решение</button>
    </form>
  )
}
function Roadmap({ db, apply, today, year, folder }: Props & { year: string }) {
  const j = db.journal || {},
    s = j.strategy,
    active = cycle(db, today),
    review = dueReview(db, today),
    [month, choose] = useState(today.startsWith(year) ? today.slice(0, 7) : year + '-01'),
    items = s?.months || []
  const change = (x: Milestone, delta: Partial<Milestone>) =>
    write(apply, (s) => ({ ...s, months: s.months?.map((m) => (m.id === x.id ? { ...m, ...delta } : m)) }))
  return (
    <>
      <section className="card stack">
        {(active || review) && <h2>Привычки сейчас</h2>}
        {active ? (
          <div className="jr-habit">
            <b>{active.cue}</b>Формируется до {shift(active.start, 27)} · {progress(j, active).wins}{' '}
            выполнений
            <small>Минимум: {active.minimum}. Отмечай выполнение на «Сегодня» или в дневнике.</small>
          </div>
        ) : review ? (
          <CycleReview db={db} apply={apply} today={today} />
        ) : (
          <HabitChoices db={db} today={today} apply={apply} folder={folder} />
        )}
        {supported(j, today).map((r) => (
          <div key={r.start} className="row">
            <b>Поддерживаю · {r.cue}</b>
            <button
              className="link"
              onClick={() =>
                write(apply, (s) => ({
                  ...s,
                  reviews: { ...s.reviews, [r.start]: { ...s.reviews![r.start], until: today } },
                }))
              }
            >
              Завершить поддержку
            </button>
          </div>
        ))}
        <details>
          <summary>История циклов</summary>
          {j.routines?.map((r) => (
            <p key={r.start}>
              {r.start} · {r.cue} · выполнено {progress(j, r).wins}/28 · {s?.reviews?.[r.start]?.note}
            </p>
          ))}
        </details>
      </section>
      <section className="stack card">
        <h2>Дорожная карта · {year}</h2>
        <small>
          Месяц — ориентир, а не дедлайн. Одна новая привычка за раз. Только явный старт запускает цикл.
        </small>
        {months.map((label, i) => {
          const key = monthKey(year, i),
            rows = items.filter((m) => m.month === key && !m.archived)
          return (
            <div key={key} className="plan-month jr-line">
              <strong>{label}</strong>
              <div className="stack">
                {!rows.length && <small>Свободно</small>}
                {rows.map((m) => {
                  const r = j.routines?.find((r) => r.milestone === m.id),
                    rev = r && s?.reviews?.[r.start]
                  return (
                    <div key={m.id}>
                      <div className="row">
                        {m.habit ? (
                          <b>{m.title}</b>
                        ) : (
                          <label className={checkClass}>
                            <input
                              type="checkbox"
                              checked={!!m.done}
                              onChange={() => change(m, { done: !m.done })}
                            />
                            {m.title}
                          </label>
                        )}
                        {m.habit &&
                          (r ? (
                            <small>
                              {rev?.until
                                ? 'Завершена'
                                : rev?.decision === 'keep'
                                  ? 'Поддерживается'
                                  : rev?.decision === 'stop'
                                    ? 'Завершена'
                                    : active?.start === r.start
                                      ? 'Формируется'
                                      : 'Ждёт обзора'}
                            </small>
                          ) : (
                            <small>В планах</small>
                          ))}
                        <button className="link" onClick={() => change(m, { archived: true })}>
                          Убрать из плана
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
        {items
          .filter((m) => m.month.startsWith(year) && m.archived)
          .map((m) => (
            <button key={m.id} className="link" onClick={() => change(m, { archived: false })}>
              Вернуть · {m.month} · {m.title}
            </button>
          ))}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget),
              title = String(f.get('item')).trim(),
              habit = !!f.get('habit')
            if (
              title &&
              write(apply, (s) => ({
                ...s,
                months: [...(s.months || []), { month, title, habit, id: uid() }],
              }))
            )
              e.currentTarget.reset()
          }}
        >
          <select aria-label="Месяц" value={month} onChange={(e) => choose(e.target.value)}>
            {months.map((label, i) => (
              <option key={label} value={monthKey(year, i)}>
                {label}
              </option>
            ))}
          </select>
          <input
            name="item"
            aria-label="Действие месяца"
            required
            maxLength={200}
            placeholder="Одно действие месяца"
          />
          <label className={checkClass}>
            <input type="checkbox" name="habit" />
            Привычка
          </label>
          <button className="outline">В план</button>
        </form>
      </section>
    </>
  )
}
const yearKey =
  'forma.plans.year.' +
  (typeof window === 'undefined' ? 'personal' : window.forma?.state('profile')?.value || 'personal')
export function Plans(
  props: Props & { initialTab?: number; initialPeriod?: string; entries: State['entries'] },
) {
  const { today, db, apply } = props,
    j = db.journal,
    s = j?.strategy,
    [year, setYear] = useState(() => {
      if (props.initialPeriod) return props.initialPeriod.slice(0, 4)
      try {
        const y = localStorage.getItem(yearKey)
        if (y && /^\d{4}$/.test(y) && +y >= 1900 && +y <= 2199) return y
      } catch {}
      return today.slice(0, 4)
    }),
    [tab, setTab] = useState(props.initialTab || 0),
    [quarter, pick] = useState(
      props.initialPeriod?.includes('-Q') ? +props.initialPeriod.slice(-1) : +periodKey(today).slice(-1),
    ),
    period = year + '-Q' + quarter
  const go = (year: string) => {
    try {
      localStorage.setItem(yearKey, year)
    } catch {}
    setYear(year)
    pick(year === today.slice(0, 4) ? +periodKey(today).slice(-1) : 1)
  }
  const years = Array.from(
    new Set([
      ...(s?.months || []).map((x) => x.month.slice(0, 4)),
      ...Object.keys(s?.areas || {}),
      ...Object.keys(s?.notes || {}).map((k) => k.slice(0, 4)),
      ...Object.keys(j?.goals || {}).map((k) => k.slice(0, 4)),
      ...(s?.goals || []).map((g) => g.period.slice(0, 4)),
    ]),
  )
    .filter((y) => y !== year)
    .sort()
  return (
    <div className="stack jr plans">
      <header>
        <h1>Планы</h1>
        {tab < 4 && (
          <div className="row">
            <button
              className="outline"
              aria-label="Предыдущий год"
              disabled={+year <= 1900}
              onClick={() => go(String(+year - 1))}
            >
              <ArrowLeft />
            </button>
            <b>{year}</b>
            <button
              className="outline"
              aria-label="Следующий год"
              disabled={+year >= 2199}
              onClick={() => go(String(+year + 1))}
            >
              <ArrowRight />
            </button>
            {years.map((y) => (
              <button key={y} className="link" onClick={() => go(y)}>
                План {y}
              </button>
            ))}
          </div>
        )}
      </header>
      <div className="row">
        {['Год', 'Квартал', 'Недели', 'Привычки', 'Идеи', 'Вишлист', 'Нагрузка'].map((v, i) => (
          <button key={v} className={tab === i ? 'primary' : 'outline'} onClick={() => setTab(i)}>
            {v}
          </button>
        ))}
      </div>
      {props.folder && tab < 2 && <NoteReview id={tab === 0 ? year : period} apply={apply} />}
      {tab === 0 ? (
        <section className="stack card" key={year}>
          <Note
            label="Главная цель года"
            value={j?.goals?.[year]}
            save={(v) =>
              apply((d) => ({ ...d, journal: { ...d.journal, goals: { ...d.journal?.goals, [year]: v } } }))
            }
          />
          <label className={checkClass}>
            <input
              type="checkbox"
              checked={!!s?.shareYear?.[year]}
              onChange={() =>
                write(apply, (x) => ({ ...x, shareYear: { ...x.shareYear, [year]: !x.shareYear?.[year] } }))
              }
            />
            Учитывать главную цель в ИИ-планировании
          </label>
          <Note
            label="Карта года по сферам"
            value={s?.areas?.[year]}
            limit={8000}
            hint="Одна строка на сферу: Работа: …, Здоровье: …"
            save={(v) => write(apply, (s) => ({ ...s, areas: { ...s.areas, [year]: v } }))}
          />
          <small>
            Карта, замеры сна, вечерние записи и идеи не входят в сводку для ИИ. Занятия и сроки автоматически
            не создаются.
          </small>
          <PlanNotes period={year} strategy={s} apply={apply} />
          {areaOptions(s, year).map((area) => {
            const rows =
              s?.goals?.filter((x) => x.period.startsWith(year) && !x.archived && x.area === area) || []
            return rows.length ? (
              <details key={area}>
                <summary>
                  {area} · {rows.filter((g) => facts(db, g, today).complete).length}/{rows.length}
                </summary>
                {rows.map((g) => (
                  <p key={g.id}>
                    <button
                      className="link"
                      onClick={() => {
                        pick(+g.period.slice(-1))
                        setTab(1)
                      }}
                    >
                      {g.period.slice(-2)} · {g.title} ·{' '}
                      {weeks(g.period)[0].from > today ? '—' : (facts(db, g, today).actual ?? '—')} /{' '}
                      {g.target} {g.unit}
                    </button>
                  </p>
                ))}
              </details>
            ) : null
          })}
          <div className="plan-quads">
            {[1, 2, 3, 4].map((q) => {
              const rows = s?.goals?.filter((x) => x.period === year + '-Q' + q && !x.archived) || []
              return (
                <button
                  key={q}
                  className="jr-habit"
                  onClick={() => {
                    pick(q)
                    setTab(1)
                  }}
                >
                  <b>
                    Q{q} · {months[(q - 1) * 3]} — {months[q * 3 - 1].toLowerCase()}
                  </b>
                  <small>
                    {rows.length
                      ? `Завершено ${rows.filter((g) => facts(db, g, today).complete).length} из ${rows.length}`
                      : j?.goals?.[year + '-Q' + q] || 'Нет целей'}
                  </small>
                </button>
              )
            })}
          </div>
        </section>
      ) : tab < 3 ? (
        <>
          <div className="row">
            {[1, 2, 3, 4].map((q) => (
              <button className="outline" aria-pressed={q === quarter} key={q} onClick={() => pick(q)}>
                Q{q}
              </button>
            ))}
          </div>
          <Quarter {...props} period={period} key={period + ':' + tab} weekly={tab === 2} />
        </>
      ) : tab === 3 ? (
        <Roadmap {...props} year={year} key={year} />
      ) : tab === 6 ? (
        <StudyLoad {...props} />
      ) : tab === 5 ? (
        <Wishlist
          items={s?.wishlist || []}
          today={today}
          update={(fn) => write(apply, (x) => ({ ...x, wishlist: fn(x.wishlist || []) }))}
        />
      ) : (
        <section className="card stack">
          <h2>Идеи без обязательств</h2>
          <p>Без сроков и напоминаний. Если появится время, выбери одну.</p>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              const title = String(new FormData(e.currentTarget).get('idea')).trim()
              if (
                title &&
                write(apply, (s) => ({
                  ...s,
                  backlog: [{ id: uid(), title, at: today }, ...(s.backlog || [])],
                }))
              )
                e.currentTarget.reset()
            }}
          >
            <input
              aria-label="Новая идея"
              placeholder="Что хочется попробовать?"
              name="idea"
              required
              maxLength={300}
            />
            <button className="primary">Сохранить идею</button>
          </form>
          {s?.backlog?.map((x) => (
            <div key={x.id} className="row jr-line">
              <span>
                {x.at} · {x.title}
              </span>
              <button
                className="link"
                onClick={() =>
                  write(apply, (s) => ({
                    ...s,
                    backlog: s.backlog?.map((b) => (b.id === x.id ? { ...b, parked: !b.parked } : b)),
                  }))
                }
              >
                {x.parked ? 'Вернуть из архива' : 'В архив'}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
