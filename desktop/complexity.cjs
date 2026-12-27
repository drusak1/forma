// A closed set of offline models. Only this function's source goes into the page.
function measure(kind, k, mode) {
  const n = 2 ** k
  if (kind === 'loops') {
    const costs = []
    for (let i = 1; i < n; i *= 2) costs.push(mode === 0 ? i : mode === 1 ? n / i : n)
    const total = costs.reduce((sum, c) => sum + c, 0)
    return {
      size: `n = ${n}`,
      rows: costs.map((v, j) => [`i = ${2 ** j}`, v]),
      code: `i = 1\nwhile i < n:\n    for j in ${['range(i)', 'range(0, n, i)', 'range(n)'][mode]}:\n        visit()\n    i *= 2`,
      result: `${costs.join(' + ')} = ${total} вызовов visit. ${['Сумма равна n − 1.', 'Сумма равна 2n − 2.', 'На каждом из log₂ n шагов выполняется n операций.'][mode]} Время ${mode === 2 ? 'Θ(n log n)' : 'Θ(n)'}, дополнительная память Θ(1), если visit работает за константу и ничего не накапливает.`,
    }
  }
  if (kind === 'bst') {
    const size = n - 1,
      path = []
    for (let x = mode ? 1 : n / 2; x <= size; x = mode ? x + 1 : x + (size + 1 - x) / 2) path.push(x)
    return {
      size: `n = ${size} узлов`,
      rows: [
        ['Идеальное дерево', k],
        ['Цепочка', size],
      ],
      code: `Ищем ${size}. Посещаем ключи:\n${path.join(' → ')}`,
      result: `Посещено узлов: ${path.length}. ${mode ? 'Вставка по возрастанию без балансировки превратила дерево в список: Θ(n).' : 'На каждом уровне остаётся половина диапазона: Θ(log n).'} Итеративному поиску нужна Θ(1) памяти. Рекурсивный вариант без оптимизации хранит до ${path.length} кадров для посещённых узлов.`,
    }
  }
  if (kind === 'recursion') {
    const rows = Array.from({ length: k + 1 }, (_, i) => [
      `Уровень ${i}`,
      mode === 0 ? 1 : mode === 1 ? 2 ** i : n,
    ])
    return {
      size: `n = ${n}`,
      rows,
      code: ['T(n) = T(n/2) + 1', 'T(n) = 2T(n/2) + 1', 'T(n) = 2T(n/2) + n'][mode] + ';  T(1) = 1',
      result: `Работа всех уровней: ${rows.reduce((s, r) => s + r[1], 0)}. ${['Одна ветвь: Θ(log n).', 'Две ветви, всего 2n − 1 вызовов: Θ(n).', 'На каждом уровне подзадачи суммарно обрабатывают n элементов: Θ(n log n).'][mode]} Пик стека — ${k + 1} кадров при последовательном обходе в глубину. Буферы и копии массивов здесь не учтены.`,
    }
  }
  const v = k,
    e = mode === 0 ? v - 1 : mode === 1 ? Math.floor((v * v) / 4) : (v * (v - 1)) / 2
  return {
    size: `V = ${v}, E = ${e}`,
    rows: [
      ['Списки: записи', 2 * e],
      ['Матрица: ячейки', v * v],
    ],
    code: `for v in adj[u]:          # список\n    consider(v)\n\nfor v in range(V):        # матрица\n    if matrix[u][v]: consider(v)`,
    result: `BFS обработал ${v} вершин. Списки: ${2 * e} проверок соседей, каждое ребро встречается с двух сторон. Матрица: ${v * v} проверок, включая пустые ячейки. ${mode ? 'Рёбер уже Θ(V²), так что оба обхода квадратичны.' : 'На пути списки дают Θ(V), матрица — Θ(V²).'} Отметки и очередь вместе занимают Θ(V) дополнительной памяти, без хранения графа.`,
  }
}
const specs = {
  loops: [
    'Почему два вложенных цикла не обязательно дают квадрат?',
    'Сначала предскажи сумму. Оставь i *= 2 и меняй только range. Размеры — степени двойки.',
    2,
    10,
    4,
    ['До i', 'С шагом i', 'Все n'],
  ],
  bst: [
    'Одинаковые ключи, разная форма дерева',
    'Ищем максимальный ключ в дереве поиска из чисел от 1 до n. Сколько узлов увидим по пути?',
    2,
    6,
    4,
    ['Сбалансировано', 'Вставка по порядку'],
  ],
  recursion: [
    'Глубина одна. Сколько работы на уровне?',
    'Сравни поиск в одной половине, обход двух половин и разделение со слиянием. Столбцы показывают работу уровня, не размер стека.',
    1,
    10,
    4,
    ['Одна половина', 'Обе половины', 'Обе + слияние'],
  ],
  graph: [
    'Что меняется при переходе от пути к плотному графу?',
    'BFS от одной вершины в связном простом неориентированном графе. Прогноз: удвоится ли число проверок при удвоении V?',
    4,
    64,
    8,
    ['Путь', 'Полный двудольный, доли почти равны', 'Полный граф'],
  ],
}
function block(kind) {
  const [title, task, min, max, value, options] = specs[kind]
  return `<aside data-model="${kind}"><small>ПРОВЕРЬ НА ДАННЫХ</small><h3>${title}</h3><p>${task}</p><label>Размер · <output></output><input type="range" min="${min}" max="${max}" value="${value}"></label><label>Вариант <select>${options.map((x) => `<option>${x}</option>`).join('')}</select></label><pre></pre><div class="counters"></div><p class="result" aria-live="polite"></p></aside>`
}
function connect(measure) {
  for (const root of document.querySelectorAll('[data-model]')) {
    const el = (q) => root.querySelector(q)
    function draw() {
      const { size, rows, code, result } = measure(
        root.dataset.model,
        Number(el('input').value),
        el('select').selectedIndex,
      )
      el('input').setAttribute('aria-valuetext', size)
      el('output').textContent = size
      el('pre').textContent = code
      el('.result').textContent = result
      const max = Math.max(...rows.map((r) => r[1]))
      el('.counters').replaceChildren(
        ...rows.map(([label, value]) => {
          const row = document.createElement('div'),
            name = document.createElement('span'),
            track = document.createElement('div'),
            bar = document.createElement('i'),
            count = document.createElement('strong')
          row.className = 'bar'
          name.textContent = label
          count.textContent = value
          bar.style.width = (100 * value) / max + '%'
          track.append(bar)
          row.append(name, track, count)
          return row
        }),
      )
    }
    el('input').oninput = el('select').onchange = draw
    draw()
  }
}
function models() {
  return `<section id="models"><small>ПЕРЕНОС НА НОВЫЕ ЗАДАЧИ</small><h2>Что именно мы считаем?</h2><p>Попробуй сначала ответить без графика. Потом поменяй один параметр, сравни два запуска и объясни разницу. Ширина полос показывает соотношение внутри одного опыта; между запусками сравнивай числа.</p>${Object.keys(specs).map(block).join('')}</section>`
}
module.exports = { measure, block, models, script: `;(${connect.toString()})(${measure.toString()})` }
