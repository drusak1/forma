import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawLab, labById, labs, started, type Journal } from '../src/dailyLabs.ts'

test('daily: each experiment has a stable unique ID, three steps, a deliverable and HTTPS documentation', () => {
  assert.equal(labById.size, labs.length)
  assert.ok(labs.length >= 30)
  for (const lab of labs) {
    assert.match(lab.id, /^[a-z-]{1,48}$/)
    assert.equal(new URL(lab.url).protocol, 'https:')
    assert.ok(lab.goal && lab.title && lab.result && lab.minutes > 0)
    assert.equal(lab.steps.length, 3)
    assert.ok(lab.steps.every((x) => x.trim()))
  }
})
test('daily: a cycle has no duplicates; no repeated challenge across boundaries', () => {
  for (const rng of [() => 0, () => 0.99999, () => 0.5]) {
    const journal: Journal = {}
    const sequence: string[] = []
    for (let i = 0; i < labs.length * 3; i++) {
      const day = new Date(Date.UTC(2026, 11, 15 + i)).toISOString().slice(0, 10)
      const row = drawLab(day, journal, rng)
      assert.ok(!sequence.slice(-7).includes(row.id))
      sequence.push(row.id)
      journal[day] = row
      if ((i + 1) % labs.length === 0) assert.equal(new Set(sequence.slice(-labs.length)).size, labs.length)
    }
  }
})
test('daily: date, not elapsed time, owns progress. Skipped dates are not created', () => {
  const original = drawLab('2026-12-31', {}, () => 0)
  assert.equal(started(original), false)
  original.note = 'test'
  original.checked.push(1)
  const j = { [original.day]: original }
  assert.equal(started(original), true)
  assert.deepEqual(
    drawLab(original.day, j, () => 0.99),
    original,
  )
  const next = drawLab('2027-01-05', j, () => 0)
  assert.notEqual(next.id, original.id)
  assert.equal(next.note, '')
  assert.deepEqual(next.checked, [])
  assert.deepEqual(Object.keys(j), ['2026-12-31'])
})
