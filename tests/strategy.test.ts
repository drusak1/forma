import { test } from 'node:test'
import a from 'node:assert/strict'
import { blank, uid, shift, minute, midnight } from '../src/domain.ts'
import {
  begin,
  carry,
  decideCycle,
  dueReview,
  progress,
  supported,
  following,
  type Objective,
} from '../src/strategy.ts'
import { balance } from '../src/habits.ts'
import { cycle, editDay } from '../src/journal.ts'
import { weeks, facts } from '../desktop/plan-facts.mjs'
import { projections } from '../desktop/journal.cjs'
import { snapshot } from '../desktop/portable.cjs'
const start = '2027-01-01',
  day = '2027-03-31',
  g: Objective = { id: uid(), period: '2027-Q1', kind: 'minutes', title: 'Практика', unit: 'мин', target: 25 }
test('weeks clip both boundaries, cover leap days exactly once and separate overnight sessions', () => {
  for (const year of [2026, 2027, 2028]) {
    let expected = year + '-01-01'
    for (let i = 1; i <= 4; i++)
      for (const w of weeks(year + '-Q' + i)) {
        a.equal(w.from, expected)
        a(w.to <= shift(w.from, 6))
        expected = shift(w.to, 1)
      }
    a.equal(expected, year + 1 + '-01-01')
  }
  const db = blank()
  db.entries = [
    {
      id: uid(),
      subject: uid(),
      date: day,
      ms: 60 * minute,
      start: midnight('2027-04-01') - 25 * minute,
      type: '',
      text: '',
    },
  ]
  a.equal(facts(db, g, day).actual, 25)
  a.equal(facts(db, { ...g, period: '2027-Q2' }, '2027-04-02').actual, 35)
  a.equal(facts(db, { ...g, subject: uid() }, day).actual, 0)
  a.equal(facts(db, { ...g, kind: 'days' }, day).actual, 1)
})
test('count vs latest measurement; no success until there is a measurement', () => {
  const db = blank(),
    m: Objective = { ...g, kind: 'level', target: 80, down: true }
  a(!facts(db, m, day).complete)
  m.values = { [start]: 84, [day]: 79 }
  a.equal(facts(db, m, day).actual, 79)
  a(facts(db, m, day).complete)
  a.equal(facts(db, { ...m, kind: 'count' }, day).actual, 163)
  a.equal(facts(db, m, start).rows.at(-1)?.actual, null)
})
test('carry moves only unfinished milestones without history, consent or checkmarks', () => {
  const original: Objective = {
    ...g,
    shared: true,
    kind: 'check',
    target: 2,
    steps: [{ text: 'A', done: start }, { text: 'B' }],
  }
  const next = carry(original)!
  a.equal(next.target, 1)
  a.equal(next.period, '2027-Q2')
  a.equal(following('2027-Q4'), '2028-Q1')
  a.equal(next.shared, false)
  a.deepEqual(next.steps, [{ text: 'B' }])
  a.equal(original.steps?.length, 2)
})
test('one forming habit; after 28 days explicit decision before another; maintenance not counted as primary', () => {
  const r = { start, cue: 'test', minimum: 'min', minutes: 7 }
  let d = begin(blank(), start, r)
  d = editDay(d, start, { habit: 'mini' })
  const date = shift(start, 28),
    newR = { ...r, start: date }
  a(cycle(d, shift(start, 27)))
  a(!cycle(d, date))
  a(dueReview(d, date))
  a.equal(begin(d, date, newR), d)
  a.equal(progress(d.journal!, r).wins, 1)
  a.equal(decideCycle(d, r, shift(start, 27), 'keep', ''), d)
  const repeated = decideCycle(d, r, date, 'repeat', '')
  a.equal(cycle(repeated, date)?.start, date)
  d = decideCycle(d, r, date, 'keep', 'GOOD')
  a.equal(supported(d.journal!, date).length, 1)
  a.equal(supported(d.journal!, start).length, 0)
  d = begin(d, date, newR)
  a.equal(cycle(d, date)?.start, date)
  a.equal(facts(d, { ...g, kind: 'habit' }, day).actual, 1)
})
test('only opted-in current and next strategy fields reach AI; strategy survives portable snapshot', () => {
  const db = blank()
  db.journal = {
    goals: { 2027: 'SECRET' },
    days: { [day]: { gratitude: 'SECRET', sleep: 7.5 } },
    strategy: {
      backlog: [{ id: uid(), title: 'SECRET', at: day }],
      areas: { 2027: 'SECRET' },
      goals: [
        { ...g, shared: true },
        { ...g, title: 'SECRET', id: uid() },
      ],
      retros: { '2027-Q1': 'SECRET' },
    },
  }
  const text = JSON.stringify(balance(db, day))
  a(!text.includes('SECRET'))
  a(text.includes('Практика'))
  const p = snapshot({ get: (k: string) => (k === 'personal' ? db : '') }).personal
  a.deepEqual(p, db)
  const notes = projections(p)
  a(notes.has('Планы/2027/Q1/Трекер.md'))
  a(notes.get('Дневник/' + day + '.md').includes('7.5'))
  a(notes.get('Планы/Backlog.md').includes('SECRET'))
})

test('wishlist: portable, no AI or calendar changes, preserves old plans, rejects unsafe links and duplicates', () => {
  const db = blank(),
    wish = {
      id: uid(),
      title: 'PRIVATE_WISH',
      category: 'Впечатления',
      price: 'до 50 €',
      url: 'https://example.org/',
      note: 'PRIVATE_WISH_NOTE\n![[untrusted]]',
      at: start,
      favorite: true,
    }
  db.journal = { strategy: { backlog: [{ id: uid(), title: 'Моя идея', at: start }], goals: [g] } }
  const before = balance(db, day),
    notes = projections(db)
  a(!notes.has('Планы/Вишлист.md'))
  const items = [wish, { ...wish, id: uid(), fulfilled: day }, { ...wish, id: uid(), archived: true }]
  const save = (wishlist: typeof items) =>
    snapshot({
      get: (k: string) =>
        k === 'personal' ? { ...db, journal: { strategy: { ...db.journal?.strategy, wishlist } } } : '',
    }).personal
  const copy = save(items)
  a.deepEqual(copy.journal.strategy.wishlist, items)
  a.deepEqual(balance(copy, day), before)
  const result = projections(copy)
  for (const [key, value] of notes) a.equal(result.get(key), value)
  const md = result.get('Планы/Вишлист.md')
  for (const label of ['## Хочу', '## Сбылось', '## Архив', wish.price, wish.url, '    ![[untrusted]]'])
    a(md.includes(label))
  a.throws(() => save([wish, wish]))
  for (const url of ['file:///private.txt', 'https://user:pass@example.org/', 'javascript:void(0)'])
    a.throws(() => save([{ ...wish, url }]))
})

test('private planning notes follow year and quarter, with no facts or AI disclosure', () => {
  const p = blank(),
    before = balance(p, day)
  const notes = { '2027': 'YEAR_PRIVATE', '2027-Q1': 'Q1_PRIVATE\n![[source]]' }
  p.journal = { strategy: { notes } }
  const copy = snapshot({ get: (k: string) => (k === 'personal' ? p : '') }).personal
  a.deepEqual(copy, p)
  a.deepEqual(balance(copy, day), before)
  const md = projections(copy)
  a(md.get('Планы/2027/Карта года.md').includes('YEAR_PRIVATE'))
  a(md.get('Планы/2027/Q1/План.md').includes('Q1_PRIVATE\n    ![[source]]'))
  a(!md.get('Планы/2027/Q1/Итоги.md').includes('Q1_PRIVATE'))
  a(!md.has('Планы/2027/Q2/План.md'))
})

test('habit options merge years and templates without activation, duplicates or archived habits', async () => {
  const { habitChoices } = await import('../src/strategy.ts')
  const db = blank(),
    m = { id: uid(), title: 'Прогулка', month: '2027-01', habit: true },
    t = { title: '  прогулка ', cue: 'После обеда', minimum: 'Выйти', minutes: 15, month: m.month }
  db.journal = {
    strategy: {
      months: [
        m,
        { ...m, title: 'Покупка', id: uid(), habit: false },
        { ...m, id: uid(), title: 'Отложено', archived: true },
      ],
    },
  }
  const list = habitChoices(db, [t, t, { ...t, title: 'Отложено' }, { ...t, title: 'Чтение' }])
  a.equal(list.length, 2)
  a.equal(list[0].milestone, m.id)
  a.equal(list[0].template?.minutes, 15)
  a(!db.journal.routines)
  const d = begin(db, start, { ...t, start, milestone: m.id })
  a.equal(habitChoices(d, [t]).length, 0)
  a.equal(begin(d, start, { ...t, start }), d)
})

test('daily ratings: independent of habit ease, optional in export and excluded from AI', () => {
  const d = blank()
  const prior = editDay(d, start, { energy: 2 })
  const now = editDay(prior, start, { mood: 5, vitality: 3 })
  const saved = snapshot({ get: (k: string) => (k === 'personal' ? now : '') }).personal
  a.deepEqual(saved, now)
  a.deepEqual(balance(now, start), balance(prior, start))
  const f = 'Дневник/' + start + '.md'
  a.match(projections(now).get(f), /Настроение: 5\/5 · Энергия: 3\/5/)
  a.match(projections(now).get(f), /лёгкость старта: 2\/5/)
  a(!projections(prior).get(f).includes('Энергия:'))
  a.throws(() => snapshot({ get: (k: string) => (k === 'personal' ? editDay(d, start, { mood: 6 }) : '') }))
})
