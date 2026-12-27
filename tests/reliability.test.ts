import { test } from 'node:test'
import a from 'node:assert/strict'
import { blank, pick } from '../src/domain.ts'
import { recall } from '../src/journal.ts'
import { propose } from '../src/assistant.ts'
import { shortages, weekFacts } from '../src/schedule.ts'
const day = '2026-12-21',
  slot = {
    id: 'a',
    slot: 1,
    chat: 'l',
    turn: 1,
    date: '2026-12-20',
    task: 'Производная функции',
    skill: 'Производная',
    result: 0,
    axes: [0],
    reason: 'ошибка',
    error: 'Потерян множитель',
  }
const subject = {
  id: 's',
  name: 'Test',
  goal: '',
  source: '',
  note: '',
  rule: '',
  plans: [],
  attempts: [slot],
}
const db = {
  ...blank(),
  subjects: [subject],
  chats: [
    {
      id: 'l',
      subject: 's',
      date: slot.date,
      title: 'Производная',
      draft: '',
      messages: [{ role: 'user', content: 'Ответ: 2x' }],
      outcome: 0,
    },
  ],
}
test('fresh mistake takes precedence over a term with later or current review', () => {
  for (const next of [day, '2027-01-10']) {
    const cards = [
        { id: 'c', term: slot.skill, date: '2026-12-01', definition: 'Определение', subject: 's' },
      ],
      ratings = [{ key: 's:c', date: '2026-12-18', next, stage: 3, score: 2 }]
    const { picked } = recall({ ...db, journal: { cards, ratings } }, day)
    a.equal(picked.length, 1)
    a(picked[0].weak)
    a.equal(picked[0].chat, 'l')
  }
})
test('no automatic resume after review postponed or removed', () => {
  const chats = [
    ...db.chats,
    {
      id: 'rev',
      reviewId: 'r',
      subject: 's',
      date: day,
      title: 'Контрольный пример',
      draft: '',
      messages: [],
    },
  ]
  for (const due of [
    [],
    [{ id: 'r', subject: 's', chat: 'l', title: 'Пример', date: '2027-01-11', moves: 1, done: false }],
  ])
    a(!pick({ ...db, chats, due }, day, [])?.chat)
})
test('extend 3 short slots without duplicating them or mutating original; respect limits', () => {
  const goal = { subject: 's', days: 3, minutes: 60 },
    agenda = {
      week: day,
      limits: Array(7).fill(90),
      slots: [1, 3, 5].map((day) => ({ subject: 's', day, minutes: 10 })),
    },
    plan = { ...db, schedules: [agenda] },
    v = { ...goal, start: day, weeks: 1, preferred: [1, 3, 5] }
  const [w] = propose(plan, day, [], v)
  a.equal(w.schedule.slots.length, 3)
  a.equal(
    w.schedule.slots.reduce((n, t) => n + t.minutes, 0),
    180,
  )
  a.equal(agenda.slots[0].minutes, 10)
  a.equal(shortages([goal], w.schedule, weekFacts(plan, day, []), day).length, 0)
  agenda.limits[3] = 30
  a.equal(propose(plan, day, [], v)[0].missing, 1)
})
