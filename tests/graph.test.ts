import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roadmap, positions, box } from '../src/graph.ts'
import type { Step } from '../src/domain.ts'
const topics = [
  'Диагностика',
  'Оценить временную и пространственную сложность',
  'Реализовать бинарный поиск',
  'Решить задачу монотонным стеком',
  'Обход бинарного дерева через рекурсию',
  'Разобрать BFS и DFS',
  'Union-Find',
  'Алгоритм Дейкстры',
]
const steps: Step[] = topics.map((title, i) => ({ id: String(i), title, track: 'Пример', done: i === 0 }))
test('branch and join without modifying progress or order', () => {
  const source = structuredClone(steps),
    nodes = roadmap(steps),
    graph = positions(nodes)
  assert.deepEqual(nodes[6].parents, ['5'])
  assert.deepEqual(nodes[7].parents, ['5'])
  assert.deepEqual(nodes[4].parents, ['2', '3'])
  assert.deepEqual(steps, source)
  for (const n of graph.items) {
    assert.ok(n.x > 0 && n.y > 0)
    for (const k of graph.items)
      if (n !== k) assert.ok(Math.abs(k.x - n.x) >= box.width || Math.abs(k.y - n.y) >= box.height)
    for (const p of n.parents) assert.ok(graph.items.find((m) => m.step.id === p)!.y < n.y)
  }
})
test('custom links ignore unknown, duplicate, self and later nodes; root and fallback', () => {
  const nodes = roadmap([
    ...steps.slice(0, 2),
    { ...steps[2], after: ['x', '2', '0', '0', '3'], short: 'Поиск' },
    { ...steps[3], after: [] },
    { ...steps[4], title: 'Языки' },
  ])
  assert.deepEqual(nodes[2].parents, ['0'])
  assert.equal(nodes[2].label, 'Поиск')
  assert.deepEqual(nodes[3].parents, [])
  assert.deepEqual(nodes[4].parents, ['3'])
  assert.equal(positions(nodes.slice(0, 1)).items.length, 1)
})

import { canSwap, proposeRoute, removeTopic, routeStats, planRequest } from '../src/plan.ts'
import { blank } from '../src/domain.ts'
import { lowerBound, labFor } from '../src/topicLab.ts'
const topic = (title: string, ...parents: number[]) => ({
  track: 'Язык',
  title,
  short: title.slice(0, 5),
  links: parents.map((from) => ({ from, why: 'Нужны окончания' })),
})
const proposal = (...topics: unknown[]) => JSON.stringify({ topics })
test('planner branches by stable IDs and joins topics across subjects of study', () => {
  const base = [{ ...steps[0], partial: 87 }]
  const plan = proposeRoute(
    base,
    proposal(topic('Глаголы', 1), topic('Существительные', 1), topic('Описать поездку', 2, 3)),
  )
  assert.equal(plan[0], base[0])
  assert.equal(plan[1].done, false)
  const graph = roadmap(plan)
  assert.deepEqual(graph[3].parents, [plan[1].id, plan[2].id])
  assert.match(graph[3].reasons[0], /окончания/)
  assert.equal(canSwap(plan, 1), true)
  assert.equal(canSwap(plan, 2), false)
  assert.deepEqual(roadmap(removeTopic(plan, plan[1].id))[2].parents, [plan[2].id])
  assert.equal(routeStats(plan).done, 1)
})
test('invalid links, duplicate topics and progress fields never partially apply', () => {
  const original = structuredClone(steps)
  for (const rows of [
    [topic('X', 1)],
    [topic('X', 2), topic('Y', 1)],
    [topic('X'), topic('Y', 1, 1)],
    [topic('X'), topic('x')],
    [topic('X', 0)],
    [{ ...topic('X'), done: true }],
    [topic('X', 99)],
  ])
    assert.throws(() => proposeRoute([], proposal(...rows)))
  const row = { number: 2, short: 'Test', links: [] }
  for (const rows of [[row, row], [{ ...row, number: 100 }], [{ ...row, links: [{ from: 1, why: ' ' }] }]])
    assert.throws(() => proposeRoute(steps, proposal(...rows), true))
  assert.deepEqual(steps, original)
})
test('relabelling leaves credit, manual roots, progress and identifiers untouched', () => {
  const plan = [steps[0], { ...steps[1], after: [], short: 'Моё' }, { ...steps[2], partial: 55 }]
  const proposed = proposeRoute(
    plan,
    proposal(...plan.map((_, i) => ({ number: i + 1, short: 'Другое', links: [] }))),
    true,
  )
  assert.equal(proposed[0], plan[0])
  assert.equal(proposed[1], plan[1])
  assert.deepEqual(
    proposed.map(({ graphHint, ...t }) => t),
    plan,
  )
  assert.deepEqual(roadmap(proposed)[2].parents, [])
  const s = {
    name: 'Предмет',
    id: 's',
    source: 'PRIVATE',
    note: 'PRIVATE',
    rule: 'PRIVATE',
    goal: 'Цель',
    plans: [],
  }
  const req = planRequest(blank(), s, plan, '2026-01-01', '', true)
  assert.doesNotMatch(JSON.stringify(req), /PRIVATE/)
  assert.deepEqual(
    JSON.parse(req[1].content).existing.map((x: any) => x.locked),
    [true, true, false],
  )
})
test('offline binary search lab: validate every interval, duplicates, empty inputs and outside values', () => {
  assert.equal(labFor('Бинарный поиск'), 'search')
  assert.equal(labFor('Польский язык'), undefined)
  for (let n = 0; n < 50; n++)
    for (let x = -1; x <= 20; x++) {
      const values = Array.from({ length: n }, (_, i) => Math.floor(i / 3))
      const { index, frames } = lowerBound(values, x)
      assert.equal(index, values.filter((v) => v < x).length)
      for (const { lo, hi, mid } of frames) {
        assert.ok(lo <= index && index <= hi && lo <= mid && mid < hi)
      }
    }
})
