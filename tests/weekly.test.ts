import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, midnight, minute, uid, type Subject, type Chat } from '../src/domain.ts'
import { weeklyData, dueWeek, saveDigest } from '../src/weekly.ts'
import { emptyChat, removeRows } from '../src/manage.ts'
import { putReading, reviseReading } from '../src/readings.ts'
const week = '2026-12-14',
  at = midnight(week)
const subject: Subject = {
  id: uid(),
  name: 'Course',
  note: 'new note',
  noteAt: at,
  source: 'private material',
  rule: '',
  goal: 'study',
  plans: [],
  steps: [{ id: uid(), title: 'T', done: false, track: 'track' }],
}
const chat: Chat = {
  id: uid(),
  date: week,
  subject: subject.id,
  title: 'T',
  draft: 'private draft',
  messages: [
    { at: at - 1, role: 'user', content: 'old content' },
    { at, role: 'user', content: 'this week' },
  ],
}
test('Sunday at 20 local, catch up Monday, year boundary', () => {
  assert.equal(dueWeek(midnight('2026-12-20') + 1199 * minute), '2026-12-07')
  assert.equal(dueWeek(midnight('2026-12-20') + 1200 * minute), week)
  assert.equal(dueWeek(midnight('2026-12-21')), week)
  assert.equal(dueWeek(midnight('2027-01-04')), '2026-12-28')
})
test('only dated evidence, split overnight entries, no archived courses or drafts, no duplicate weeks', () => {
  const db = {
    ...blank(),
    subjects: [subject, { ...subject, id: uid(), archived: true, note: 'secret' }],
    chats: [chat],
    entries: [
      {
        id: uid(),
        date: week,
        subject: subject.id,
        start: at - minute,
        ms: 2 * minute,
        type: 'Test',
        text: 'manual log',
      },
    ],
  }
  const data = weeklyData(db, week)!
  assert.equal(data.ms, minute)
  assert.equal(data.lessons, 1)
  const payload = data.messages[1].content
  for (const t of ['this week', 'manual log', 'new note']) assert.ok(payload.includes(t))
  assert.doesNotMatch(payload, /old content|private|secret/)
  assert.equal(weeklyData(db, '2026-12-21'), undefined)
  const v = { at, week, text: 'one', final: false, lessons: 1, ms: minute }
  assert.deepEqual(saveDigest(saveDigest(db, v), { ...v, final: true }).digests, [{ ...v, final: true }])
})
test('revision preserves identity, topic, history and original content', () => {
  const { id, readings } = putReading(subject, 'lesson', 'first', 'one', chat)
  const second = putReading({ ...subject, readings }, 'lesson', 'second', 'two', undefined, id)
  assert.equal(second.readings.length, 1)
  const next = second.readings[0]
  assert.equal(next.stepId, subject.steps![0].id)
  assert.equal(next.versions![0].body, 'one')
  const restored = reviseReading(next, next.versions![0])
  assert.equal(restored.body, 'one')
  assert.equal(restored.versions![0].body, 'two')
})
test('deletion detaches time, preserves a started follow-up and protects active sessions', () => {
  const repeat = {
    id: uid(),
    chat: chat.id,
    subject: subject.id,
    title: 'redo',
    date: week,
    done: false,
    moves: 0,
    fresh: true,
  }
  const db = {
    ...blank(),
    subjects: [subject],
    chats: [chat, { ...chat, id: uid(), reviewId: repeat.id }],
    due: [repeat],
    entries: [
      { id: uid(), chat: chat.id, date: week, subject: subject.id, ms: minute, type: 'timer', text: 'T' },
    ],
  }
  const next = removeRows(db, subject.id, [chat.id])
  assert.equal(next.entries[0].chat, undefined)
  assert.equal(next.due.length, 0)
  assert.equal(next.chats[0].reviewId, undefined)
  assert.equal(emptyChat(db, chat), false)
  const active = { ...db, timer: { chat: chat.id, id: uid(), start: at, beat: at } }
  assert.equal(removeRows(active, subject.id), active)
  assert.equal(removeRows(db, subject.id).entries.length, 0)
})
