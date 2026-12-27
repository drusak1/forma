import { test } from 'node:test'
import a from 'node:assert/strict'
import { uid, type Subject } from '../src/domain.ts'
import { sheetTasks } from '../src/sheetTasks.ts'
const steps = ['Classification', 'Regression', 'Language'].map((title, i) => ({
  id: uid(),
  title,
  track: i === 2 ? 'Other' : 'ML',
  done: false,
}))
const course: Subject = {
  id: uid(),
  name: 'Example',
  steps,
  plans: [],
  note: '',
  goal: '',
  source: '',
  rule: '',
}
const groups = [
  {
    name: 'Practice.pdf',
    label: 'Private filename',
    links: steps
      .slice(0, 2)
      .map((t, i) => ({
        step: t.id,
        number: i + 1,
        title: t.title,
        item: uid(),
        assigned: false,
        available: true,
      })),
  },
]
const file = { id: uid(), name: 'Practice.pdf' }
const reply = {
  homeworkFiles: [file],
  sheets: [
    {
      tasks: [
        { n: 5, body: 'linear regression https://private.test' },
        { n: 6, body: 'Classifier /Users/private' },
        { n: 7, body: 'See book' },
      ],
      outside: [8, 9],
    },
  ],
}
test('local checklists preserve lesson scope, dates, source and numbers; never send text by default', async () => {
  const r = await sheetTasks(course, groups, reply, '2026-03-16', async () => {
    throw Error()
  })
  const h = r.next.homework[0]
  a.deepEqual(
    h.lessonIds,
    steps.slice(0, 2).map((t) => t.id),
  )
  a.equal(h.items?.length, 3)
  a.equal(h.due, '2026-03-16')
  a.match(r.message, /8, 9/)
  a.equal(h.files?.[0], file)
  const split = await sheetTasks(
    course,
    groups,
    { ...reply, sheets: [{ tasks: Array.from({ length: 151 }, (_, i) => ({ n: i + 1, body: 'x' })) }] },
    '',
    async () => {
      throw Error()
    },
  )
  a.deepEqual(
    split.next.homework.map((h) => h.items?.length || 1),
    [50, 50, 50, 1],
  )
  a.equal(split.next.homework[3].text, 'Задача 151')
})
test('model only chooses within selected scope; abstentions remain visible; invalid or incomplete mapping rejected', async () => {
  const r = await sheetTasks(
    course,
    groups,
    reply,
    '',
    async (_, data) => {
      a.doesNotMatch(JSON.stringify(data), /private|Language|Practice.pdf/i)
      return { answer: '{"lessons":[2,1,0]}' }
    },
    'mock',
  )
  a.deepEqual(
    r.next.homework.map((h) => h.lessonIds?.[0]),
    [steps[1].id, steps[0].id, undefined],
  )
  a.match(r.next.homework[2].text, /уточнить урок/)
  a.equal(new Set(r.next.homework.map((h) => h.id)).size, 3)
  for (const answer of ['{"lessons":[3,1,0]}', '{"lessons":[1]}'])
    await a.rejects(sheetTasks(course, groups, reply, '', async () => ({ answer }), 'mock'))
})
