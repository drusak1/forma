import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, uid } from '../src/domain.ts'
import { topicHistory } from '../src/topic.ts'
test('topic history only includes linked active sessions for this subject', () => {
  const t = { id: uid(), title: 'T', track: 'Test', done: false },
    s = { id: uid(), steps: [t], rule: '', note: '', goal: '', source: '', name: 'A', plans: [] }
  const c = {
    id: uid(),
    subject: s.id,
    stepId: t.id,
    title: 'T',
    date: '2026-12-15',
    messages: [],
    draft: '',
  }
  const db = {
    ...blank(),
    subjects: [s],
    chats: [c, { ...c, id: uid(), archived: true }, { ...c, id: uid(), subject: uid() }],
  }
  assert.deepEqual(topicHistory(db, s, t).chats, [c])
})

test('topic follows nested reviews and fresh retries, not archived evidence or trashed editions', () => {
  const t = { id: uid(), title: 'T', track: 'Test', done: true, creditedBy: uid() }
  const subject = uid(),
    date = '2026-01-01',
    chat = t.creditedBy
  const c = {
    subject,
    id: chat,
    stepId: t.id,
    title: 'T',
    date,
    messages: [{ role: 'user' as const, content: 'Мой пример' }],
    draft: '',
    summary: 'Зачтено',
  }
  const repeat = { id: uid(), subject, chat, date, title: 'R', done: true, moves: 0, fresh: true }
  const r = { ...c, id: uid(), title: 'R', reviewId: repeat.id }
  const next = { ...repeat, id: uid(), chat: r.id, done: false }
  const a = {
    id: uid(),
    slot: 0,
    turn: 1,
    date,
    chat,
    task: 'Exercise',
    skill: 'Logic',
    result: 2,
    reason: 'hint',
    axes: [1],
    error: 'E',
  }
  const fresh = {
    ...c,
    id: uid(),
    stepId: undefined,
    title: 'Retry',
    challenge: { kind: 'redo' as const, skill: a.skill, task: a.task, key: a.id + ':2:0' },
  }
  const note = { stepId: t.id, id: uid(), at: 1, body: 'test', title: 'Lesson', kind: 'lesson' as const }
  const s = {
    id: subject,
    name: 'A',
    plans: [],
    goal: '',
    source: '',
    note: '',
    rule: '',
    steps: [t],
    attempts: [a],
    readings: [note, { ...note, id: uid(), at: 3, trashed: true }, { ...note, id: uid(), at: 2 }],
  }
  const db = { ...blank(), subjects: [s], chats: [fresh, r, c], due: [repeat, next] }
  const h = topicHistory(db, s, t)
  assert.deepEqual(h.chats, [fresh, r, c])
  assert.deepEqual(h.due, [next])
  assert.equal(h.skills[0].name, 'Logic')
  assert.equal(h.errors.length, 1)
  assert.equal(h.readings[0].at, 2)
  assert.match(h.status, /Зачтено/)
  assert.match(topicHistory(db, s, { ...t, creditedBy: 'manual' }).status, /вручную/)
  assert.deepEqual(topicHistory({ ...db, chats: [fresh, r, { ...c, archived: true }] }, s, t).chats, [])
})
