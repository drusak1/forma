import type { Reading, Step, Subject } from './domain.ts'

// Associations are not prerequisites. Derive them per subject, never store them in the plan.
const tags = {
  graph:
    /(?:^|[^\p{L}])граф(?:а|е|ом|у|ы|ов|ам|ами|ах)?(?!\p{L})|(?:списк|матриц)\S* смежности|\bgraphs?\b/iu,
  bfs: /\bbfs\b|(?:обход|поиск)\S* в ширину/i,
  dfs: /\bdfs\b|(?:обход|поиск)\S* в глубину/i,
  dijkstra: /дейкстр|\bdijkstra/i,
  topo: /топологическ\S* сортиров|topological sort/i,
  dsu: /union[ -]?find|\bdsu\b|непересекающ\S* множеств/i,
  heap: /(?:^|[^\p{L}])куч[аеуи]|приоритетн\S* очеред|\bheap\b/iu,
  queue: /(?:^|[^\p{L}])очеред[ьи]|\bqueue\b/iu,
  stack: /(?:^|[^\p{L}])стек(?:[ауе]|ом|и|ов)?(?!\p{L})|\bstack\b/iu,
  recursion: /рекурси|recursi/i,
  tree: /дерев[оаеуь]|\bbst\b|\btrees?\b/i,
  complexity:
    /асимптот|big[ -]?o\b|временн\S* (?:и пространственн\S* )?сложност|сложност\S* алгоритм|[оo],? Ω (?:и )?Θ/iu,
  bitset: /битов\S* массив|\bbitset\b/i,
}
type Tag = keyof typeof tags
function concepts(text: string) {
  if (/граф (?:знаний|обучения)/i.test(text)) return []
  const found = (Object.keys(tags) as Tag[]).filter((k) => tags[k].test(text))
  // Two specialised graph algorithms are not related just because both say “graph”.
  return found.filter(
    (k) =>
      !(k === 'graph' && found.some((x) => ['bfs', 'dfs', 'dsu', 'dijkstra', 'topo'].includes(x))) &&
      !(k === 'queue' && found.includes('heap')) &&
      !((k === 'queue' || k === 'stack') && /монотонн/i.test(text)),
  )
}
const pairs: [Tag, Tag, string][] = [
  ['graph', 'bfs', 'BFS перебирает соседей вершины и обходит граф по слоям.'],
  ['graph', 'dfs', 'DFS спускается по рёбрам графа и возвращается при исчерпании соседей.'],
  ['graph', 'topo', 'Топологическая сортировка задаёт порядок в ориентированном графе без циклов.'],
  ['graph', 'dijkstra', 'Для Дейкстры у рёбер графа нужны неотрицательные веса.'],
  ['graph', 'dsu', 'Union-Find поддерживает компоненты связности при добавлении рёбер.'],
  ['bfs', 'dfs', 'Сравни порядок обхода одного графа в ширину и в глубину.'],
  ['bfs', 'dijkstra', 'BFS минимизирует число рёбер, Дейкстра — сумму неотрицательных весов.'],
  ['heap', 'dijkstra', 'Куча помогает выбрать вершину с наименьшей текущей оценкой расстояния.'],
  ['bfs', 'queue', 'Очередь FIFO сохраняет порядок слоёв в BFS.'],
  ['dfs', 'stack', 'Возврат в DFS удобно проследить по стеку.'],
  ['dfs', 'recursion', 'Рекурсивный DFS хранит путь в стеке вызовов.'],
  ['dfs', 'topo', 'В DAG обратный порядок выхода из DFS даёт топологическую сортировку.'],
  ['dfs', 'dsu', 'DFS находит компоненты, а Union-Find поддерживает их при добавлении рёбер.'],
  ['tree', 'dfs', 'Рекурсивный обход дерева — пример обхода в глубину.'],
  ['tree', 'bfs', 'Обход дерева по уровням — частный случай BFS.'],
  [
    'recursion',
    'stack',
    'Глубина вложенных вызовов определяет размер стека при фиксированном размере кадра.',
  ],
]
function why(a: Tag[], b: Tag[]) {
  return pairs.find(([x, y]) => (a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x)))?.[2]
}
function stepTags(t: Step) {
  return concepts([t.title, t.short, t.graphHint?.short].join(' '))
}
export function extraTopics(focus: Step, steps: Step[]) {
  const a = stepTags(focus)
  return steps.flatMap((step) => {
    const reason = step.id !== focus.id && why(a, stepTags(step))
    return reason ? [{ step, reason }] : []
  })
}
function describe(r: Reading) {
  let sections: { title: string; section: number; tags: Tag[] }[] = []
  try {
    const body = JSON.parse(r.body)
    if (Array.isArray(body?.sections))
      sections = body.sections.slice(0, 10).map((s: { title?: string; text?: string }, section: number) => {
        const title = typeof s?.title === 'string' ? s.title : ''
        // In prose use only distinctive names, not generic words like tree, graph or queue.
        const text = typeof s?.text === 'string' ? s.text.slice(0, 12000) : ''
        const named: Tag[] = ['bfs', 'dfs', 'dijkstra', 'topo', 'dsu', 'bitset']
        return { title, section, tags: [...concepts(title), ...named.filter((k) => tags[k].test(text))] }
      })
  } catch {
    /* Older chapters may have no structured headings. */
  }
  return {
    id: r.id,
    title: r.title,
    stepId: r.stepId,
    tags: concepts(r.title),
    sections,
  }
}
type Chapter = ReturnType<typeof describe>
function mention(source: Chapter, chapter: Chapter) {
  // Permit direct section references in any subject, not just registered algorithms.
  const label = source.title.trim().toLowerCase()
  return chapter.sections.find(
    (s) =>
      s.tags.some((k) => source.tags.includes(k) && !chapter.tags.includes(k)) ||
      (label.length >= 9 && label !== chapter.title.toLowerCase() && s.title.trim().toLowerCase() === label),
  )
}
function direct(a: Step | undefined, b: Step | undefined) {
  if (!a || !b || a.id === b.id) return
  if (a.after?.includes(b.id)) return 'Связь из плана'
  if (!a.after) return a.graphHint?.links.find((l) => l.id === b.id)?.why
}
// Do not send chapter text to a model or use arbitrary URLs from the body.
export function chapterIndex(subject: Subject) {
  const steps = new Map(subject.steps?.map((t) => [t.id, t]))
  const chapters = (subject.readings || [])
    .filter((r) => r.kind === 'lesson' && !r.trashed)
    .sort((a, b) => b.at - a.at)
    .map(describe)
  function links(source: Chapter) {
    const step = steps.get(source.stepId || '')
    return chapters
      .flatMap((target) => {
        if (target.id === source.id) return []
        const other = steps.get(target.stepId || '')
        const section = mention(source, target),
          back = mention(target, source)
        const reason = section
          ? `Раздел: ${section.title}`
          : back
            ? `Подробнее по разделу «${back.title}»`
            : why(source.tags, target.tags) || direct(step, other) || direct(other, step)
        return reason
          ? [
              {
                id: target.id,
                title: target.title,
                reason,
                section: section?.section,
                rank: section ? 0 : back ? 1 : 2,
              },
            ]
          : []
      })
      .sort((a, b) => a.rank - b.rank)
  }
  return {
    fromReading(id: string) {
      const chapter = chapters.find((c) => c.id === id)
      return chapter ? links(chapter) : []
    },
    fromStep(step: Step) {
      return links({ id: '', title: step.title, stepId: step.id, tags: stepTags(step), sections: [] }).filter(
        (link) => chapters.find((c) => c.id === link.id)?.stepId !== step.id,
      )
    },
  }
}
