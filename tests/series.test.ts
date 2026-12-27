import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, context, minute, midnight, shift, uid, type Subject, type Chat } from '../src/domain.ts'
import type { Attempt } from '../src/learning.ts'
import { challenge, nextReview, reviews, insertPractice, undoPractice } from '../src/coaching.ts'
import { articleFrom, askArticle, attention, softmax } from '../src/research.ts'
import { compare } from '../src/metrics.ts'
const day = '2026-03-30',
  id = uid(),
  cid = uid()
const s: Subject = {
  id,
  name: 'Math',
  rule: '',
  note: 'SECRET notes',
  goal: 'proof',
  plans: [],
  source: 'SECRET material',
  steps: [{ id: uid(), title: 'next', track: 'Original', done: false }],
}
const c: Chat = {
  id: cid,
  subject: id,
  title: 'History',
  messages: [{ role: 'user', content: 'SECRET old answer' }],
  draft: '',
  date: day,
  outcome: 2,
  summary: 'SECRET hints',
}
const attempt: Attempt = {
  id: uid(),
  slot: 0,
  turn: 1,
  chat: cid,
  date: day,
  task: 'Problem',
  skill: 'Logic',
  result: 2,
  reason: 'SECRET feedback',
  error: 'counterexample',
  axes: [1],
}
const course = { ...s, attempts: [attempt] },
  db = { ...blank(), subjects: [course], chats: [c] }
test('adaptive practice: one evidence-based suggestion, different kinds, no repeat after dismissal', () => {
  const later = shift(day, 2),
    rec = nextReview(db, later, 30)!
  assert.equal(nextReview(db, day, 30), undefined)
  assert.equal(rec.kind, 'redo')
  assert.equal(nextReview(db, later, 15)?.kind, 'recall')
  assert.equal(nextReview({ ...db, coachOff: true }, later, 30), undefined)
  assert.equal(nextReview({ ...db, subjects: [{ ...course, dismissed: [rec.key] }] }, later, 30), undefined)
  const due = {
    id: uid(),
    chat: cid,
    subject: id,
    title: 'redo',
    fresh: true,
    date: later,
    moves: 0,
    done: false,
  }
  assert.equal(nextReview({ ...db, due: [due] }, later, 30), undefined)
  for (const [i, kind] of ['transfer', 'transfer', 'mixed', 'retention'].entries()) {
    const attempts = Array.from({ length: i + 1 }, (_, n) => ({
      ...attempt,
      id: uid(),
      date: shift(day, -n),
      error: '',
      result: 3,
    }))
    assert.equal(reviews(db, { ...s, attempts }, day, 60)[0].kind, kind)
  }
  assert.equal(
    reviews(db, { ...s, attempts: [attempt, { ...attempt, id: uid() }] }, day, 30)[0].kind,
    'error',
  )
})
test('new challenge prompt with a time budget excludes past answers, sources and hints', () => {
  const q = challenge(nextReview(db, shift(day, 5), 30)!)
  const chat = {
    ...c,
    id: uid(),
    title: 'Redo',
    fresh: true,
    budget: 15,
    mode: 'exam' as const,
    messages: [],
    summary: undefined,
    outcome: undefined,
    challenge: q,
  }
  const raw = JSON.stringify(context(db, chat, s.note))
  assert.doesNotMatch(raw, /SECRET/)
  assert.match(raw, /без подсказок/)
  assert.match(raw, /remainingMinutes/)
})
test('coach change is explicit, undo protects a started topic', () => {
  const r = nextReview(db, shift(day, 5), 30)!,
    changed = insertPractice(s, r, Date.now())
  assert.equal(changed.steps?.length, 2)
  assert.equal(s.steps?.length, 1)
  assert.deepEqual(undoPractice(changed, db).steps, s.steps)
  assert.equal(undoPractice(changed, { ...db, chats: [{ ...c, stepId: changed.change!.stepId }] }), changed)
})
test('period comparison splits midnight, counts actual applications and excludes other subjects', () => {
  const start = midnight(shift(day, -6))
  const e = {
    id: uid(),
    subject: id,
    date: day,
    start: start - minute,
    ms: 2 * minute,
    type: 'Test',
    text: '',
  }
  const [now, prior] = compare({ ...db, entries: [e, { ...e, subject: uid() }] }, course, day, 7)
  assert.equal(now.ms, minute)
  assert.equal(prior.ms, minute)
  assert.equal(now.total, 1)
  assert.equal(now.independent, 0)
  assert.equal(prior.total, 0)
})
test('reader preserves page numbers and shares just the selected text with the tutor', () => {
  const a = articleFrom({
    authors: 'A',
    pdf: true,
    title: 'B',
    pages: ['', 'hidden fragment. selection.', 'c'.repeat(5000)],
  })
  assert.equal(a.sections[0].page, 2)
  assert.ok(a.sections.length > 2)
  const payload = JSON.stringify(askArticle(s, a, 'selection', 'why?'))
  assert.doesNotMatch(payload, /SECRET|hidden fragment/)
  assert.match(payload, /selection/)
  const untitled = articleFrom({ title: '', authors: '', pdf: false, pages: ['hidden fragment. selection.'] })
  assert.doesNotMatch(JSON.stringify(askArticle(s, untitled, 'selection', 'why?')), /hidden fragment/)
  assert.throws(() => askArticle(s, a, 'invented', 'what?'))
})
test('scaled attention reproduces unit dimension and normalizes every row', () => {
  const d1 = attention(1, 1)
  assert.deepEqual(d1.raw, d1.scaled)
  assert.deepEqual(softmax([10000, 10000]), [0.5, 0.5])
  for (const d of [4, 16, 128, 256]) {
    const { raw, scaled } = attention(d, 3)
    for (const row of [...raw, ...scaled]) assert.ok(Math.abs(row.reduce((s, x) => s + x, 0) - 1) < 1e-10)
    assert.ok(Math.max(...scaled[0]) <= Math.max(...raw[0]))
  }
})
import { parsePlot, plot, curves, type Curve } from '../src/plots.ts'
test('plots accept only known formulas; local numbers are finite over the entire input range', () => {
  assert.equal(parsePlot('<forma-plot>constructor</forma-plot>').curve, undefined)
  assert.equal(parsePlot('Text<forma-plot>sine</forma-plot>').curve, 'sine')
  for (const c of Object.keys(curves) as Curve[])
    for (const a of [0.1, 1, 4]) assert.ok(plot(c, a).ys.every(Number.isFinite))
  assert.equal(plot('sigmoid', 2).ys[60], 0.5)
})
