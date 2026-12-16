import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, start, stop, pick, local, monday, type State } from '../src/domain.ts'
import {
  newSession,
  advance,
  begin,
  reveal,
  probeRequest,
  reviewRequest,
  selectQuestion,
  answers,
  verifiedReport,
  type Session,
} from '../src/interview.ts'
import { cases, tracks } from '../src/interviewCases.ts'
import { weeklyData } from '../src/weekly.ts'
import { stepForChat } from '../src/plan.ts'
const now = new Date('2026-01-21T11:00:00').getTime()
const db: State = {
  ...blank(),
  subjects: [
    {
      id: 's',
      name: 'Study',
      plans: [],
      source: 'PRIVATE',
      note: 'PRIVATE',
      rule: 'PRIVATE',
      goal: 'Learn',
      steps: [{ id: 'step', title: 'Интервью · Два индекса', track: 'Main', done: false }],
    },
  ],
}
function run(d: State, answer: string, at: number, op: 'submit' | 'finish' | 'skip' = 'submit', choice = 0) {
  const c = { ...d.chats[0], draft: answer } as Session
  return advance({ ...d, chats: [c] }, c, at, op, choice)
}
test('all scenarios work offline, skip and finish do not grant lesson credit or leak hints', () => {
  assert.equal(Object.keys(cases).length, 10)
  assert.equal(new Set(Object.values(cases).map((t) => t.track)).size, Object.keys(tracks).length)
  for (const [key, t] of Object.entries(cases)) {
    const c = newSession('s', key, t.minutes, false, false, now)
    let d = begin(db, c, now)
    assert.equal(reveal(c), c)
    assert.equal(probeRequest({ ...c, draft: 'test' }), undefined)
    assert.equal(reviewRequest(c, []), undefined)
    assert.equal(pick(d, local(now), []).chat, undefined)
    assert.equal(stepForChat(db.subjects[0], c), undefined)
    assert.equal(begin(d, newSession('s', key, 10, false, false, now), now), d)
    assert.equal(t.rounds.length, 3)
    assert.equal(advance(d, c, now + 1, 'submit'), d)
    d = run(d, 'ANSWER_PRIVATE', now + 5000)
    assert.equal(d.chats[0].messages.length, 3)
    d = run(d, '', now + 10000, 'skip')
    d = run(d, 'last', now + 20000)
    assert.equal(d.timer, undefined)
    assert.equal(d.chats[0].outcome, 0)
    assert.equal(d.subjects, db.subjects)
    assert.equal(d.due.length, 0)
    assert.equal(d.entries[0].ms, 20000)
    assert.deepEqual(
      answers(d.chats[0] as Session, d.entries).map((x) => x.seconds),
      [5, 5, 10],
    )
    assert.deepEqual(d.chats[0].interview?.skipped, [1])
    assert.ok(!JSON.stringify(weeklyData(d, monday(local(now)))).includes('ANSWER_PRIVATE'))
    assert.equal(advance(d, d.chats[0] as Session, now + 21000, 'finish'), d)
  }
})
test('training records hints once, honors pauses and does not accept a stale draft', () => {
  const c = reveal(newSession('s', 'polish1', 15, true, false, now))
  assert.deepEqual(reveal(c).interview.hints, [0])
  const d = begin(db, c, now)
  const paused = stop(d, now + 5000)
  assert.equal(advance(paused, c, now + 8000, 'skip'), paused)
  const resumed = start(paused, c.id, now + 15000)
  assert.equal(advance(resumed, { ...c, draft: 'other' }, now + 16000, 'submit'), resumed)
  const end = run(resumed, 'Dzień dobry', now + 17000, 'finish'),
    first = answers(end.chats[0] as Session, end.entries)[0]
  assert.equal(first.seconds, 7)
  assert.equal(first.hint, true)
  assert.throws(() => newSession('s', '__proto__', 25, true, false, now))
  assert.throws(() => newSession('s', 'polish1', 0, true, false, now))
})
test('live AI can select only a scenario prompt; reports require quotes from every actual response', () => {
  const c = newSession('s', 'pair1', 30, false, true, now)
  const draft = { ...c, draft: 'answer one' }
  const request = JSON.stringify(probeRequest(draft))
  assert.ok(request.includes('answer one'))
  assert.ok(!request.includes(cases.pair1.rounds[1].hint))
  assert.ok(!request.includes('PRIVATE'))
  assert.equal(selectQuestion('2', 2), 1)
  assert.equal(selectQuestion('2\nAnswer', 2), 0)
  assert.equal(selectQuestion('3', 2), 0)
  let d = run(begin(db, c, now), 'answer one', now + 1, 'submit', 1)
  assert.equal(d.chats[0].messages[2].content, cases.pair1.rounds[1].questions[1])
  d = run(d, '', now + 2, 'skip')
  d = run(d, 'answer three', now + 3)
  const chat = d.chats[0] as Session
  const payload = JSON.stringify(reviewRequest(chat, d.entries))
  assert.ok(!payload.includes('PRIVATE'))
  assert.ok(!payload.includes('Пропущено'))
  const feedback = [
    { number: 1, quote: 'one', strength: 'yes', improve: 'more' },
    { number: 3, quote: 'three', strength: 'ok', improve: 'test' },
  ]
  const raw = (rows: typeof feedback) => JSON.stringify({ summary: 'OK', feedback: rows, next: ['review'] })
  assert.equal(verifiedReport(chat, raw(feedback))?.summary, 'OK')
  assert.equal(verifiedReport(c, raw(feedback)), undefined)
  assert.equal(verifiedReport(chat, raw(feedback.slice(1))), undefined)
  assert.equal(verifiedReport(chat, 'bad'), undefined)
  assert.equal(verifiedReport(chat, raw([feedback[0], { ...feedback[1], quote: 'one' }])), undefined)
  assert.equal(verifiedReport(chat, raw([feedback[0], { ...feedback[1], number: 2 }])), undefined)
})

test('AI latency is not study time or response time; resuming invalidates a delayed submission', () => {
  const c = { ...newSession('s', 'pair1', 30, false, true, now), draft: 'ok' }
  const d = begin(db, c, now)
  const late = advance(d, c, now + 3000, 'submit', 1, now + 11000)
  assert.equal(late.timer?.start, now + 11000)
  assert.equal(late.chats[0].messages[1].at, now + 3000)
  assert.equal(late.chats[0].messages[2].at, now + 11000)
  const finished = run(late, 'end', now + 16000, 'finish')
  assert.deepEqual(
    answers(finished.chats[0] as Session, finished.entries).map((x) => x.seconds),
    [3, 5],
  )
  assert.equal(
    finished.entries.reduce((n, x) => n + x.ms, 0),
    8000,
  )
  const resumed = start(stop(d, now + 4000), c.id, now + 6000)
  assert.equal(advance(resumed, c, now + 3000, 'submit', 0, now + 11000), resumed)
})
