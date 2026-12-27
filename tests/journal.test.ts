import { test } from 'node:test'
import a from 'node:assert/strict'
import { blank, uid, shift, minute, type State } from '../src/domain.ts'
import { cycle, recall, rate, editDay, suggestedState } from '../src/journal.ts'
import { balance, caution, workload } from '../src/habits.ts'
import { operate } from '../src/operator.ts'
import { weeklyData } from '../src/weekly.ts'
import { propose } from '../src/assistant.ts'
const today = '2026-12-21',
  id = uid(),
  second = uid()
const sample = (): State => ({
  ...blank(),
  subjects: [id, second].map((k, i) => ({
    id: k,
    name: i ? 'ML' : 'PL',
    source: '',
    goal: '',
    note: '',
    rule: '',
    plans: i ? [] : [{ week: today, days: 7, minutes: 90 }],
  })),
  journal: {
    routines: [
      { start: shift(today, -1), minutes: 45, subject: id, cue: 'После кофе', minimum: 'Открыть задачу' },
    ],
    days: { [shift(today, -1)]: { habit: 'miss', text: 'PRIVATE-XYZ' } },
  },
})
test('one habit: minimum counts and pause is not a miss; 28 days, no synthetic time', () => {
  let d = sample()
  a(cycle(d, shift(today, 26)))
  a(!cycle(d, shift(today, 27)))
  a.equal(balance(d, today).habit?.previous, 'miss')
  d = editDay(d, today, { habit: 'mini' })
  a.equal(balance(d, today).habit?.successes, 1)
  a.equal(d.entries.length, 0)
  d = editDay(d, today, { habit: 'skip' })
  a.equal(balance(d, today).habit?.successes, 0)
  a.equal(balance(d, shift(today, 1)).habit?.previous, 'skip')
})
test('budget includes goals not yet scheduled without counting planned or logged minutes twice', () => {
  const d = sample()
  d.entries = [{ id: uid(), subject: id, date: today, ms: 30 * minute, text: 'lesson', type: 'manual' }]
  d.schedules = [{ week: today, limits: Array(7).fill(90), slots: [{ subject: id, day: 0, minutes: 90 }] }]
  a.equal(workload(d, today).forecast, 630)
  a.match(caution(d, today, second, 3, 30, today), /90 мин выше/)
  a(!JSON.stringify(weeklyData(d, today)).includes('PRIVATE-XYZ'))
})
test('agent sees Atomic Habits, recent miss and minimum, not personal diary; refuses silent expansion', async () => {
  const state = sample()
  const r = await operate({
    state,
    entries: [],
    today,
    q: 'Хочу изучать ML 3 раза в неделю по 30 минут',
    folder: false,
    history: [],
    model: 'fake',
    cancelled: () => false,
    progress: () => {},
    content: false,
    call: async (_, data: any) => {
      if (data.operatorFormat === 'review') return { answer: '{"ok":true}' }
      const text = JSON.stringify(data)
      a.match(text, /Atomic Habits/)
      a.match(text, /Открыть задачу/)
      a.match(text, /miss/)
      a(!text.includes('PRIVATE-XYZ'))
      return {
        answer: JSON.stringify({
          actions: [{ op: 'schedule', course: 2, days: 3, weeks: 4, minutes: 30, next: false, weekdays: [] }],
        }),
      }
    },
  })
  a(r.proposal)
  a(!r.proposal.auto)
  a.match(r.text, /сверх|выше бюджета/)
  a(!state.schedules)
})
test('pause inclusive, no automatic scheduling on paused days', () => {
  const d = sample()
  d.journal!.priorities = { [id]: { mode: 'pause', until: shift(today, 4) } }
  a.equal(suggestedState(d, today).subjects.length, 1)
  a.equal(suggestedState(d, shift(today, 5)).subjects.length, 2)
  a.deepEqual(
    propose(d, today, [], {
      type: 'calendar',
      subject: id,
      days: 3,
      minutes: 30,
      weeks: 1,
      start: today,
      preferred: [],
    })[0].added,
    [5, 6],
  )
})
test('STICK: 1/3/7/21/60, three distinct prompts per day, assisted attempts shorten, no effect on existing due', () => {
  let d = sample()
  d.journal!.cards = Array.from({ length: 5 }, (_, i) => ({
    id: uid(),
    date: today,
    subject: i === 4 ? second : id,
    term: 'item ' + i,
    definition: 'definition',
  }))
  a.equal(recall(d, today).picked.length, 0)
  let day = shift(today, 1)
  const items = recall(d, day).picked
  a.equal(items.length, 3)
  a.equal(items[1].subject, second)
  for (const item of items) d = rate(d, day, item, 2)
  a.equal(recall(d, day).picked.length, 0)
  a.equal(d.journal?.ratings?.length, 3)
  a.equal(rate(d, day, items[0], 2), d)
  d.journal!.cards = d.journal!.cards!.slice(0, 1)
  for (const interval of [3, 7, 21, 60]) {
    day = shift(day, interval)
    const item = recall(d, day).picked[0]
    a(item)
    d = rate(d, day, item, interval === 60 ? 0 : 2)
  }
  a.equal(d.journal?.ratings?.[0].next, shift(day, 1))
  a.deepEqual(d.due, [])
})
