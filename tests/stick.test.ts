import { test } from 'node:test'
import a from 'node:assert/strict'
import { blank, context, shift, uid, type Chat, type State, type Subject } from '../src/domain.ts'
import { parseObservation, observationRequest } from '../src/learning.ts'
import { decideConcept, extractConcepts, pendingConcepts, weekEvidence } from '../src/knowledge.ts'
import { recall, rate } from '../src/journal.ts'
import { stickRequest, stickResponse } from '../src/stick.ts'
const day = '2026-12-20',
  tomorrow = shift(day, 1),
  s: Subject = { id: uid(), name: 'PL', rule: '', note: '', goal: '', source: '', plans: [] }
const x = {
  turn: 2,
  term: 'zależeć od',
  section: 'Рекция',
  quote: 'После od нужен родительный падеж.',
  definition: 'Зависеть от. To zależy od pogody.',
}
const c: Chat = {
  id: uid(),
  date: day,
  title: 'Rekcja',
  subject: s.id,
  messages: [
    { role: 'user', content: 'Это мой ответ.' },
    { role: 'assistant', content: x.quote },
  ],
  draft: '',
  outcome: 1,
  concepts: [x],
}
const db: State = {
  ...blank(),
  subjects: [s],
  chats: [c],
  journal: { days: { [day]: { text: 'PRIVATE-XYZ' } } },
}
test('only verified final concepts from a tutor turn survive; malformed candidates do not lose practice', () => {
  const raw = JSON.stringify({
    attempts: [],
    concepts: [
      null,
      { ...x, quote: 'Вымышленная цитата' },
      { ...x, turn: 1, quote: c.messages[0].content },
      x,
      { ...x, term: ' ZALEŻEĆ  OD ' },
    ],
  })
  a.deepEqual(parseObservation(raw, s, c).concepts, [x])
  a.deepEqual(extractConcepts({ ...c, outcome: undefined }, [x]), [])
  a.match(observationRequest(s, c)[0].content, /concepts/)
  a(!JSON.stringify(observationRequest(s, c)).includes('PRIVATE-XYZ'))
})
test('confirmation, dismissal, reanalysis and stale proposals never duplicate or resurrect cards', () => {
  a.equal(recall(db, tomorrow).available, 0)
  for (const val of [undefined, x]) {
    const next = decideConcept(db, c.id, x, day, val)
    a.equal(next.journal?.cards?.length || 0, val ? 1 : 0)
    a.equal(pendingConcepts(next, { ...next.chats[0], concepts: [x] }).length, 0)
    a.equal(decideConcept(next, c.id, x, day, x), next)
  }
  a.equal(decideConcept(db, c.id, { ...x, term: 'other' }, day, x), db)
})
test('STICK: tiny request, malformed grade, hint cap, no advancement without accepted score, no mastery change', () => {
  const d = decideConcept(db, c.id, x, day, x),
    item = recall(d, tomorrow).picked[0]
  a.equal(recall(d, day).available, 0)
  const q = JSON.stringify(stickRequest('grade', s.name, item, 'question', 'attempt', 'hint'))
  a(!q.includes('PRIVATE-XYZ'))
  a(!q.includes(c.messages[0].content))
  a.throws(() => stickResponse('grade', 'not json', false))
  a.throws(() => stickResponse('grade', '{"score":4,"text":"no"}', false))
  a.throws(() => stickResponse('hint', '{"score":2,"text":"no"}', false))
  const g = stickResponse('grade', '{"score":2,"text":"OK"}', true)
  a.equal(g.score, 1)
  a.equal(d.journal?.ratings, undefined)
  const next = rate(d, tomorrow, item, 2, true)
  a.equal(next.journal!.ratings![0].next, shift(tomorrow, 3))
  a.equal(next.chats, d.chats)
  a.equal(next.due, d.due)
  a.equal(rate(next, tomorrow, item, 1), next)
  const chat = { ...c, id: uid(), outcome: undefined }
  a.match(JSON.stringify(context(next, chat, '')), /принятая проверка ИИ/)
  a.doesNotMatch(JSON.stringify(context(next, { ...chat, fresh: true }, '')), /принятая проверка ИИ/)
})
test('rolling seven days: counts unresolved difficulties, excludes older, future and fixed errors', () => {
  const attempts = [-7, -6, -2, -1, 0, 1].map((n, i) => ({
    id: uid(),
    chat: c.id,
    turn: 1,
    slot: i,
    task: 'case',
    skill: 'case',
    result: 1,
    error: 'genitive',
    axes: [],
    reason: 'reason',
    date: shift(day, n),
    fixed: n === 0,
  }))
  const rows = weekEvidence({ ...db, subjects: [{ ...s, attempts }] }, day)
  a.equal(rows[0].errors, 3)
  a.equal(rows[0].attempts, 4)
})
