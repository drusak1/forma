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
