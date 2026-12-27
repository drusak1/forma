import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSet, withExercises, parseMapping, mapPrompt } from '../src/taskSet.ts'
import { request } from '../src/assistant.ts'
import { blank, uid, type Subject } from '../src/domain.ts'
import { markPart } from '../src/homework.ts'
const base: Subject = {
  id: uid(),
  name: 'Статистика',
  source: '',
  goal: '',
  plans: [],
  note: '',
  rule: '',
  steps: ['Regression', 'PCA', 'Trees', 'Trees'].map((title) => ({
    title,
    track: 'Models',
    done: false,
    id: uid(),
  })),
}
test('new subjects and external sets: ambiguous, absent or moved topics are never guessed by number', () => {
  const s =
    '## Регрессия | Regression\n- A\n## Trees\n- B\n## Other\n- C\n- [x] D\n[Oops](file:///a)\nhttps://name:password@invalid.test/x'
  const { rows, skipped, invalid } = parseSet(s, base)
  assert.equal(rows.length, 3)
  assert.equal(skipped, 1)
  assert.equal(invalid, 2)
  assert.equal(rows[0].lesson, base.steps![0].id)
  assert.deepEqual(
    rows.slice(1).map((r) => r.lesson),
    ['', ''],
  )
  assert.equal(parseSet(s, { ...base, steps: base.steps!.slice().reverse() }).rows[0].lesson, rows[0].lesson)
  assert.throws(() => withExercises({ ...base, steps: [] }, rows, '', 'agent'))
  assert.equal(parseSet(s, { ...base, steps: [] }).rows[0].lesson, '')
  const found = request(
    'По статистике из 150 задач сделать дз по урокам',
    { ...blank(), subjects: [base] },
    '2026-03-01',
  )
  assert(found.type === 'lessons' && found.list && !found.filter)
})
test('150 tasks grouped, links retained, partial or completed tasks never reissued; scope is per subject', () => {
  const raw =
    '## PCA\n' +
    Array.from({ length: 150 }, (_, i) => `- [Problem ${i}](https://example.org/${i})`).join('\n')
  const { rows } = parseSet(raw, base)
  assert.equal(rows.length, 150)
  const added = withExercises(base, rows, '', 'agent')
  assert.equal(added.homework.length, 3)
  assert.equal(added.homework[0].items!.length, 50)
  added.homework[0] = markPart(added.homework[0], 3)
  added.homework[1].done = true
  assert.equal(parseSet(raw, added).skipped, 150)
  assert.throws(() => withExercises(added, rows, '', 'agent'))
  assert.equal(parseSet(raw, base).rows.length, 150)
  assert(!JSON.stringify(mapPrompt(base.steps!, rows)).includes('example.org'))
  assert.equal(base.homework, undefined)
})
test('AI returns only references to current plan or skip, must match input cardinality', () => {
  assert.deepEqual(parseMapping('{"lessons":[1,0]}', base.steps!, 2), [base.steps![0].id, ''])
  for (const values of [[-1], [4.2], [5], [1, 1], ['1']])
    assert.throws(() => parseMapping(JSON.stringify({ lessons: values }), base.steps!, 1))
})
