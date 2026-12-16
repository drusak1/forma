import { sessionMinutes, recentWeek } from '../src/schedule.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, minute, plan, shift, type State, type Subject, type Entry } from '../src/domain.ts'
import {
  agenda,
  goalsFor,
  loadMs,
  remaining,
  saveWeek,
  shortages,
  suggestWeek,
  weekFacts,
  weekFor,
} from '../src/schedule.ts'
import { removeRows } from '../src/manage.ts'
const week = '2026-12-14',
  tuesday = shift(week, 1),
  next = shift(week, 7)
function course(id: string, days = 3, minutes = 30): Subject {
  return { id, name: id, goal: 'study', note: '', source: '', rule: '', plans: [{ week, days, minutes }] }
}
const entry = (subject: string, date: string, n: number): Entry => ({
  subject,
  id: subject + date + n,
  date,
  ms: n * minute,
  text: '',
  type: 'time',
})
const db: State = {
  ...blank(),
  subjects: [course('a'), course('b', 2, 45), { ...course('archived'), archived: true }],
  entries: [entry('a', week, 12), entry('a', week, 18), entry('b', tuesday, 15)],
  due: [
    {
      subject: 'b',
      chat: 'old',
      id: 'review',
      date: week,
      title: 'Recall',
      fresh: true,
      done: false,
      moves: 0,
    },
  ],
}
const goals = goalsFor(db, week),
  facts = weekFacts(db, week, db.entries),
  limits = [0, 45, 75, 90, 90, 0, 0]
const draft = suggestWeek(week, tuesday, goals, limits, facts)
test('measured days, partial reviews, rest days and archived subjects', () => {
  assert.equal(draft.slots.length, 4)
  assert.ok(draft.slots.every((t) => t.day >= 1 && t.day <= 4 && t.subject !== 'archived'))
  assert.ok(draft.slots.some((t) => t.day === 1 && t.subject === 'b' && remaining(t, facts) === 30))
  assert.deepEqual(shortages(goals, draft, facts, tuesday), [])
  assert.equal(weekFor(db, week), undefined)
  const saved = saveWeek(db, draft, goals)
  assert.equal(saved.entries, db.entries)
  assert.equal(saved.chats, db.chats)
  assert.equal(saved.due, db.due)
  assert.equal(agenda(saved, tuesday, db.entries)[0].review?.id, 'review')
  assert.equal(agenda(saved, tuesday, [...db.entries, entry('b', tuesday, 30)])[0].left, 0)
  assert.equal(weekFor(saved, next), undefined)
  assert.ok(removeRows(saved, 'b').schedules?.[0].slots.every((t) => t.subject !== 'b'))
})
test('missed days are proposed again, not silently rescheduled, and shortages stay explicit', () => {
  const s = { ...blank(), subjects: [course('a', 2)] },
    g = goalsFor(s, week),
    f = weekFacts(s, week, [])
  const w = suggestWeek(week, week, g, [30, 30, 30, 0, 0, 0, 0], f)
  const saved = saveWeek(s, w, g)
  assert.deepEqual(shortages(g, w, f, tuesday), [{ subject: 'a', days: 1 }])
  const update = suggestWeek(week, tuesday, g, w.limits, f)
  assert.deepEqual(
    update.slots.map((t) => t.day),
    [1, 2],
  )
  assert.equal(weekFor(saved, week)?.slots[0].day, 0)
  const last = shift(week, 6),
    short = suggestWeek(week, last, g, [0, 0, 0, 0, 0, 0, 20], f)
  assert.equal(short.slots.length, 0)
  assert.equal(shortages(g, short, f, last)[0].days, 2)
})
test('editing next week keeps this week and does not change plan completion', () => {
  const w = { ...draft, week: next, slots: [] },
    changed = saveWeek(
      db,
      w,
      goals.map((g) => ({ ...g, days: 1 })),
    )
  assert.equal(plan(changed.subjects[0], week).days, 3)
  assert.equal(plan(changed.subjects[0], next).days, 1)
  assert.equal(saveWeek(changed, w, goals).schedules?.length, 1)
  assert.equal(changed.subjects[0].steps, undefined)
})
test('capacity, uniqueness, deterministic drafts and arbitrary weekday boundaries', () => {
  for (let k = 0; k < 45; k++) {
    const start = shift(week, k % 7),
      caps = Array.from({ length: 7 }, (_, i) => ((i * k) % 11) * 15)
    const x = suggestWeek(week, start, goals, caps, facts)
    assert.deepEqual(x, suggestWeek(week, start, goals, caps, facts))
    assert.equal(new Set(x.slots.map((t) => t.subject + t.day)).size, x.slots.length)
    assert.ok(x.slots.every((t) => t.day >= k % 7))
    assert.ok(loadMs(x, facts, start).every((n, i) => n <= Math.max(caps[i] * minute, facts.usedMs[i])))
  }
})

test('confirmed next week cannot inherit a later edit to this week', () => {
  const future = saveWeek(db, { week: next, slots: [], limits }, goals)
  const edited = saveWeek(
    future,
    draft,
    goals.map((g) => ({ ...g, days: 1 })),
  )
  assert.equal(plan(edited.subjects[0], week).days, 1)
  assert.equal(plan(edited.subjects[0], next).days, 3)
})
test('suggest a realistic duration only from several observed days of a finished week', () => {
  const rows = [entry('a', week, 18), entry('a', tuesday, 23)]
  assert.equal(recentWeek(course('a'), next, tuesday, rows, false).suggest, undefined)
  assert.equal(recentWeek(course('a'), next, next, rows.slice(0, 1), false).suggest, undefined)
  assert.equal(recentWeek(course('a'), next, next, rows, false).suggest, 20)
  assert.equal(sessionMinutes(40, 15), 15)
  assert.equal(sessionMinutes(10, 30), 10)
  assert.equal(sessionMinutes(350, 0), 240)
})

test('partial minutes consume actual capacity, not two separately rounded intervals', () => {
  const s = { ...blank(), subjects: [course('a', 1)] },
    f = weekFacts(s, week, [entry('a', week, 10.5)])
  const draft = suggestWeek(week, week, goalsFor(s, week), [30, 0, 0, 0, 0, 0, 0], f)
  assert.equal(draft.slots.length, 1)
  assert.equal(loadMs(draft, f, week)[0], 30 * minute)
})
