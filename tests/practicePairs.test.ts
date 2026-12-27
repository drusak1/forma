import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from '../src/assistant.ts'
import { blank, uid } from '../src/domain.ts'
import { describe, pairs } from '../src/practicePairs.ts'
import type { VaultScan } from '../src/platform.ts'
const steps = ['Thermal motion', 'Energy levels'].map((title) => ({
  id: uid(),
  title,
  track: 'Physics',
  done: false,
}))
const file = (name: string, attached: Record<string, string> = {}) => ({ token: uid(), name, attached })
const scan = (...rows: VaultScan['rows']) => ({ token: uid(), rows, folder: 'Files', skipped: 0 })
test('Obsidian homework requests route to practice instead of library sync, generic across subjects', () => {
  const course = { id: uid(), name: 'Физика', source: '', goal: '', rule: '', note: '', plans: [], steps }
  const state = { ...blank(), subjects: [course, { ...course, id: uid(), name: 'Механика' }] }
  for (const q of [
    'можно добавить в физику задачи и сделать домашку к уркоам. они в обсидиане problems_N и lecture N подписаны',
    'ожно сделать домашку в физику из Obsidian lecture N',
    'Добавь в физике упражнения по урокам из Obsidian',
  ]) {
    const r = request(q, state, '2026-03-16')
    assert(r.type === 'lessons' && r.vault && r.subject === course.id, q)
  }
  assert.equal(request('синк Obsidian', state, '2026-03-16').type, 'sync')
})
test('matching number pairs only within one course; do not map by ordinal or include solutions', () => {
  const lecture = file('a/Lecture 11.pdf'),
    sheet = file('a/problems_11.pdf')
  const found = pairs(
    scan(
      lecture,
      sheet,
      file('b/Lecture 11.pdf'),
      file('a/problems_11_solutions.pdf'),
      file('a/problems_3.pdf', { a: 'practice' }),
      file('a/answers/problems_4.pdf'),
    ),
    steps,
  )
  assert.equal(found.length, 1)
  assert.equal(found[0].theory, lecture)
  assert.equal(found[0].step, '')
  const choice = describe(found[0], steps, 'Seminar 12', 'Lecture 11 Thermal motion')
  assert.equal(choice.step, steps[0].id)
  assert(choice.warning)
})
