// Use a small connected undirected graph. All labels, edges and actions are built in.
function graphFrames(mode, source, bridge, cost) {
  const edges = [
    ['A', 'B', 1],
    ['A', 'C', 2],
    ['B', 'D', 2],
    ['C', 'E', 2],
    ['D', 'E', 1],
  ]
  if (bridge) edges.push(['B', 'E', cost])
  const names = ['A', 'B', 'C', 'D', 'E']
  const neighbours = Object.fromEntries(names.map((v) => [v, []]))
  for (const [a, b, w] of edges) {
    neighbours[a].push([b, w])
    neighbours[b].push([a, w])
  }
  for (const v of names) neighbours[v].sort(([x], [y]) => x.localeCompare(y))
  const weighted = mode === 'dijkstra'
  const pending = [source],
    done = [],
    distance = { [source]: 0 },
    parent = {},
    frames = []
  const record = (message) => {
    const frontier = pending.map((v) => (weighted ? `${v}:${distance[v]}` : v)).join(' → ') || 'пусто'
    const label =
      mode === 'dfs' ? 'Стек (верх справа)' : weighted ? 'Кандидаты по расстоянию' : 'Очередь (первый слева)'
    const table = names.map((v) => `${v}: ${distance[v] ?? '∞'}`).join(' · ')
    frames.push({
      done: [...done],
      pending: [...pending],
      parent: { ...parent },
      message,
      state:
        `${label}: ${frontier}\nПорядок: ${done.join(' → ') || '—'}` +
        (mode === 'dfs' ? '' : `\nРасстояния: ${table}`),
    })
  }
  if (mode === 'base') {
    const lists = names.map((v) => `${v}: ${neighbours[v].map(([x]) => x).join(', ')}`)
    const matrix = names.map(
      (v) => `${v}  ${names.map((x) => +neighbours[v].some(([n]) => n === x)).join(' ')}`,
    )
    return {
      edges,
      frames: [
        {
          done: [source],
          pending: neighbours[source].map(([v]) => v),
          parent: {},
          message: `У ${source} соседей: ${neighbours[source].length}. В списках ${edges.length * 2} записей для ${edges.length} рёбер, в матрице всегда 25 ячеек.`,
          state: `Списки смежности\n${lists.join('\n')}\n\nМатрица смежности\n   A B C D E\n${matrix.join('\n')}`,
        },
      ],
    }
  }
  if (mode === 'dfs') {
    done.push(source)
    record(`Входим в ${source}. Запоминаем вершину в стеке.`)
    while (pending.length) {
      const v = pending.at(-1),
        next = neighbours[v].find(([x]) => !done.includes(x))
      if (!next) {
        pending.pop()
        record(
          `У ${v} не осталось новых соседей. ${pending.length ? 'Возвращаемся в ' + pending.at(-1) + '.' : 'Обход окончен.'}`,
        )
        continue
      }
      const [x] = next
      parent[x] = v
      done.push(x)
      pending.push(x)
      record(`Спускаемся из ${v} в ${x} — первого ещё не посещённого соседа.`)
    }
  } else {
    record(`Стартуем из ${source}. Остальные расстояния пока неизвестны.`)
    while (pending.length) {
      const v = pending.shift()
      done.push(v)
      const changes = []
      for (const [x, w] of neighbours[v]) {
        const next = distance[v] + (weighted ? w : 1)
        if (done.includes(x) || next >= (distance[x] ?? Infinity)) continue
        changes.push(`${x}: ${distance[x] ?? '∞'} → ${next}`)
        parent[x] = v
        distance[x] = next
        if (!pending.includes(x)) pending.push(x)
      }
      if (weighted) pending.sort((a, b) => distance[a] - distance[b] || a.localeCompare(b))
      record(
        `${weighted ? 'Фиксируем ближайшую вершину' : 'Берём из очереди'} ${v}. ${changes.length ? 'Обновляем ' + changes.join(', ') + '.' : 'Улучшений нет.'}`,
      )
    }
  }
  return { edges, frames }
}
function connectGraph(graphFrames) {
  const root = document.querySelector('#graph-demo'),
    el = (q) => root.querySelector(q),
    svg = el('svg'),
    pos = { A: [32, 106], B: [132, 35], C: [132, 177], D: [292, 35], E: [292, 177] }
  const names = { base: 'Представление графа', bfs: 'BFS', dfs: 'DFS', dijkstra: 'Дейкстра' }
  const mode = el('.algorithm')
  for (const value of root.dataset.modes.split(',')) mode.add(new Option(names[value], value))
  mode.parentElement.hidden = mode.options.length === 1
  let i = 0
  function draw() {
    const m = mode.value,
      weighted = m === 'dijkstra',
      bridge = el('.bridge').checked
    const { edges, frames } = graphFrames(m, el('.source').value, bridge, Number(el('.cost').value))
    const f = frames[i]
    el('.cost').parentElement.hidden = !weighted || !bridge
    el('output').textContent = el('.cost').value
    el('.state').textContent = f.state
    el('.result').textContent = f.message
    el('.caption').textContent = {
      base: 'Неориентированный граф. Выбери вершину и посмотри на её соседей. Какие две ячейки матрицы изменятся, если убрать B–E?',
      bfs: 'Каждое ребро стоит один шаг. Соседи идут по алфавиту. Убери B–E. Почему расстояние до E из A не изменилось? А если стартовать из B?',
      dfs: 'Идём к первому непосещённому соседу по алфавиту. Когда придётся вернуться?',
      dijkstra:
        'Все веса положительны. Из A сравни путь до E при весе B–E, равном 1 и 8. При равенстве выбираем по алфавиту. Для наглядности кандидаты отсортированы, это не реализация кучи.',
    }[m]
    el('nav').hidden = m === 'base'
    el('.prev').disabled = !i
    el('.next').disabled = i === frames.length - 1
    el('.counter').textContent = `Шаг ${i} / ${frames.length - 1}`
    svg.replaceChildren()
    function add(tag, attrs, text) {
      const item = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v)
      if (text != null) item.textContent = text
      svg.append(item)
    }
    for (const [a, b, w] of edges) {
      const [x1, y1] = pos[a],
        [x2, y2] = pos[b]
      const on =
        f.parent[b] === a || f.parent[a] === b || (m === 'base' && [a, b].includes(el('.source').value))
      add('line', { x1, y1, x2, y2, stroke: on ? '#08786f' : '#bdcbca', 'stroke-width': on ? 4 : 2 })
      if (weighted)
        add(
          'text',
          {
            x: (x1 + x2) / 2 + 7,
            y: (y1 + y2) / 2 - 5,
            stroke: 'white',
            'stroke-width': 4,
            'paint-order': 'stroke',
          },
          w,
        )
    }
    for (const [v, [x, y]] of Object.entries(pos)) {
      const done = f.done.includes(v)
      add('circle', {
        cx: x,
        cy: y,
        r: 18,
        fill: done ? '#075c59' : f.pending.includes(v) ? '#ffe3ae' : '#edf1f0',
        stroke: '#9baead',
      })
      add('text', { x, y: y + 5, 'text-anchor': 'middle', fill: done ? 'white' : '#163f41' }, v)
    }
  }
  root.querySelectorAll('input,select').forEach(
    (input) =>
      (input.oninput = () => {
        i = 0
        draw()
      }),
  )
  el('.prev').onclick = () => {
    i--
    draw()
  }
  el('.next').onclick = () => {
    i++
    draw()
  }
  el('.reset').onclick = () => {
    i = 0
    draw()
  }
  draw()
}
function graphLesson(modes) {
  return `<section id="graph-demo" data-modes="${modes.join(',')}"><small>ПРОВЕРЬ НА ГРАФЕ</small><h2>Что изменит одно ребро?</h2><aside><p class="caption"></p><label>Режим <select class="algorithm"></select></label> <label>Вершина <select class="source"><option>A</option><option>B</option><option>C</option><option>D</option><option>E</option></select></label> <label><input class="bridge" type="checkbox" checked> Ребро B–E</label><label> Вес B–E: <output></output><input class="cost" type="range" min="1" max="10" value="8"></label><svg viewBox="0 0 324 212" style="display:block;max-width:440px;width:100%;margin:auto" role="img" aria-label="Неориентированный граф из пяти вершин"></svg><nav><button class="prev">← Шаг</button><small class="counter"></small><button class="next">Шаг →</button><button class="reset">Сначала</button></nav><pre class="state"></pre><p class="result" role="status"></p></aside></section>`
}
module.exports = {
  graphFrames,
  graphLesson,
  script: `;(${connectGraph.toString()})(${graphFrames.toString()})`,
}
