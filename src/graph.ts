import { Graph, layout } from '@dagrejs/dagre'
import type { Step } from './domain.ts'

// Plans created before the graph only have ordered learning objectives. These
// suggestions use concepts, never a particular learner's IDs or positions.
const concepts: [string, RegExp, ...string[]][] = [
  ['Диагностика', /диагностик|leetcode easy и medium/i],
  ['Анализ сложности', /временн.+пространствен.+сложност|asymptotic|big o/i, 'Диагностика'],
  ['Хеши и префиксные суммы', /хеш-таблиц.+префиксн/i, 'Анализ сложности'],
  ['Два указателя и окно', /двумя указател.+скользящ/i, 'Хеши и префиксные суммы'],
  ['Бинарный поиск', /бинарн.+поиск/i, 'Анализ сложности'],
  ['Монотонный стек', /монотонн.+стек/i, 'Анализ сложности'],
  ['Куча и Top K', /top k.+куч/i, 'Анализ сложности'],
  ['Деревья и рекурсия', /бинарн.+дерев.+рекурс/i, 'Бинарный поиск', 'Монотонный стек'],
  ['Обходы графов', /bfs.+dfs/i, 'Деревья и рекурсия'],
  ['Поиск с возвратом', /поиск.+возврат|с возвратом|backtracking/i, 'Деревья и рекурсия'],
  ['Двумерная динамика', /двумерн.+динамич|2d dp/i, 'Основы динамики'],
  ['Основы динамики', /динамическ.+программир/i, 'Поиск с возвратом'],
  ['Пробное интервью', /пробн.+интервью/i, 'Основы динамики', 'Обходы графов'],
  ['Цикл в списке', /цикл.+связн.+списк/i, 'Два указателя и окно'],
  ['Разворот списка', /развернут.+спис/i, 'Цикл в списке'],
  ['Слияние интервалов', /объединени.+интервал/i, 'Два указателя и окно'],
  ['Медиана в потоке', /медиан.+поток/i, 'Куча и Top K'],
  ['Префиксное дерево', /\btrie\b|префиксн.+дерев/i, 'Деревья и рекурсия'],
  ['LRU-кеш', /\blru\b/i, 'Разворот списка'],
  ['Union-Find', /union.find/i, 'Обходы графов'],
  ['Алгоритм Дейкстры', /дейкстр|dijkstra/i, 'Обходы графов', 'Куча и Top K'],
  ['Жадные алгоритмы', /жадн.+решен/i, 'Слияние интервалов'],
  ['Монотонная очередь', /монотонн.+очеред/i, 'Два указателя и окно', 'Монотонный стек'],
  [
    'Комбинация паттернов',
    /leetcode hard.+паттерн/i,
    'Двумерная динамика',
    'Жадные алгоритмы',
    'Алгоритм Дейкстры',
    'Монотонная очередь',
  ],
]
export function roadmap(steps: Step[]) {
  const known = new Map<string, string>(),
    seen = new Set<string>()
  const nodes = steps.map((step, i) => {
    const concept = concepts.find(([, match]) => match.test(step.title))
    const suggested = concept?.slice(2).flatMap((name) => known.get(String(name)) || []) || []
    const inferred = suggested.length ? suggested : i ? [steps[i - 1].id] : []
    const parents = [
      ...new Set(
        (step.after ?? step.graphHint?.links.map((l) => l.id) ?? inferred).filter((id) => seen.has(id)),
      ),
    ]
    if (concept) known.set(concept[0], step.id)
    seen.add(step.id)
    const reasons = parents.map((id) => {
      const explanation = step.graphHint?.links.find((l) => l.id === id)?.why
      if (explanation) return 'Планировщик: ' + explanation
      if (step.after) return 'Связь выбрана вручную.'
      return suggested.length
        ? 'Подобрано по названию темы.'
        : 'Соседние темы в плане. Это не обязательное условие.'
    })
    return {
      step,
      i,
      label: step.short || step.graphHint?.short || concept?.[0] || step.title,
      parents,
      reasons,
    }
  })
  return nodes
}
export const box = { width: 176, height: 67 }
export function positions(nodes: ReturnType<typeof roadmap>) {
  // Rank from the roots so children appear directly below their prerequisites.
  const g = new Graph().setGraph({
    rankdir: 'BT',
    ranker: 'longest-path',
    nodesep: 24,
    ranksep: 46,
    marginx: 24,
    marginy: 24,
  })
  for (const n of nodes) {
    g.setNode(n.step.id, { ...box })
    for (const id of n.parents) g.setEdge(n.step.id, id, {})
  }
  layout(g)
  const edges = g.edges().map(({ v, w }) => {
    const points: { x: number; y: number }[] = g.edge(v, w).points.slice().reverse()
    const path = points
      .map(({ x, y }, i) => {
        if (!i) return `M${x} ${y}`
        const p = points[i - 1],
          mid = (p.y + y) / 2
        return `C${p.x} ${mid} ${x} ${mid} ${x} ${y}`
      })
      .join(' ')
    return { v: w, w: v, path }
  })
  return {
    width: g.graph().width!,
    height: g.graph().height!,
    edges,
    items: nodes.map((n) => {
      const { x, y } = g.node(n.step.id)
      return { ...n, x: x as number, y: y as number }
    }),
  }
}
