import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, context, uid, type Subject, type Chat } from '../src/domain.ts'
import {
  decide,
  evidenceRows,
  forget,
  learningContext,
  mergeObservation,
  parseObservation,
  shouldObserve,
  skills,
} from '../src/learning.ts'
import { resolveAgent, roleFor, defaults } from '../src/agents.ts'
import { removeRows } from '../src/manage.ts'
const s: Subject = { id: uid(), goal: 'practice', name: 'A', plans: [], source: '', note: '', rule: '' }
const c: Chat = {
  id: uid(),
  title: 'Task',
  subject: s.id,
  date: '2026-03-15',
  draft: '',
  messages: [
    { role: 'assistant', content: 'question' },
    { role: 'user', content: 'My answer' },
    { role: 'assistant', content: 'feedback' },
  ],
}
const fact = {
  turn: 2,
  task: 'Problem',
  skill: 'Unique Skill',
  result: 2,
  axes: [1, 2],
  reason: 'with hint',
  error: 'index',
}
const input = (row = fact) =>
  JSON.stringify({ attempts: [row], preference: { turn: 2, text: 'please explain' } })
const analysis = parseObservation(input(), s, c)
const course = mergeObservation(s, analysis),
  a = course.attempts[0]
const db = { ...blank(), subjects: [course], chats: [c] }
test('per-task mode needs a finished student turn; end only mode ignores it', () => {
  const raw = '{"completedTurns":[2]}'
  assert.ok(shouldObserve(c, raw, 'task'))
  assert.ok(!shouldObserve(c, raw, 'lesson'))
  assert.ok(!shouldObserve(c, '{"completedTurns":[3]}', 'task'))
  assert.ok(!shouldObserve(c, undefined, 'task'))
  assert.ok(!shouldObserve({ ...c, observation: { through: 3, status: 'ready', final: false } }, raw, 'task'))
  assert.ok(shouldObserve({ ...c, outcome: 0 }, undefined, 'lesson'))
  assert.ok(!shouldObserve({ ...c, outcome: 1 }, raw, 'off'))
})
test('invalid evidence never creates claims; proposals require confirmation', () => {
  assert.throws(() => parseObservation(input({ ...fact, turn: 1 }), s, c))
  assert.throws(() => parseObservation(input({ ...fact, turn: 8 }), s, c))
  assert.equal(course.rule, '')
  assert.equal(db.rule, '')
  const p = course.proposals[0]
  const accepted = decide(db, s.id, p, 'subject', p.text)
  assert.equal(accepted.subjects[0].rule, p.text)
  assert.equal(accepted.rule, '')
  const rejected = decide(db, s.id, p, 'reject', p.text)
  assert.equal(mergeObservation(rejected.subjects[0], analysis).proposals.length, 0)
})
test('a renamed task never duplicates or overwrites edits; forgetting or deleting a chat clears evidence', () => {
  const renamed = parseObservation(input({ ...fact, task: 'Reworded', result: 3 }), course, c)
  const edited = { ...course, attempts: [{ ...a, result: 0, edited: true }] }
  assert.deepEqual(mergeObservation(edited, renamed).attempts, edited.attempts)
  assert.equal(mergeObservation(forget(course, a), renamed).attempts.length, 0)
  const removed = removeRows(db, s.id, [c.id])
  assert.equal(removed.subjects[0].attempts?.length, 0)
  assert.equal(removed.subjects[0].proposals?.length, 0)
})
test('transfer and delayed recall need different evidence, not just a successful attempt', () => {
  assert.deepEqual(
    skills([a])[0].axes.map((x) => x?.result),
    [undefined, 2, undefined, undefined],
  )
  const later = { ...a, id: uid(), date: '2026-03-18', result: 3 }
  assert.deepEqual(
    skills([later, a])[0].axes.map((x) => x?.result),
    [undefined, 3, undefined, 3],
  )
  assert.equal(skills([{ ...later, task: 'Another problem' }, a])[0].axes[2]?.result, 3)
})
test('no practice leakage between subjects, archived conversations or fresh attempts', () => {
  const other = { ...s, id: uid(), name: 'B' },
    next = { ...c, id: uid(), messages: [] }
  assert.match(JSON.stringify(context(db, next, '')), /Unique Skill/)
  assert.doesNotMatch(JSON.stringify(context(db, { ...next, fresh: true }, '')), /Unique Skill/)
  assert.doesNotMatch(
    JSON.stringify(context({ ...db, subjects: [course, other] }, { ...next, subject: other.id }, '')),
    /Unique Skill/,
  )
  assert.equal(evidenceRows({ ...db, chats: [{ ...c, archived: true }] }, course).length, 0)
  assert.equal(learningContext(db, other, '').length, 0)
})
test('automatic and explicit model selection preserve independent reasoning levels', () => {
  const models = [
    { slug: 'chat', name: 'Chat', levels: ['high', 'low'] },
    { slug: 'sol', name: 'Sol', levels: ['medium', 'low'] },
  ]
  assert.equal(roleFor('weekly'), 'planner')
  assert.equal(roleFor('wrapup'), 'observer')
  assert.equal(roleFor('lesson'), 'notebook')
  assert.equal(resolveAgent('tutor', defaults, models, 'chat', models[1]).slug, 'chat')
  assert.equal(resolveAgent('planner', defaults, models, 'chat', models[1]).effort, 'medium')
  const custom = { ...defaults, roles: { observer: { slug: 'chat', effort: 'low' } } }
  assert.equal(resolveAgent('observer', custom, models, 'chat', models[1]).effort, 'low')
  assert.equal(resolveAgent('notebook', custom, models, 'chat', models[1]).effort, 'medium')
})
