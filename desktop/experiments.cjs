// Shipped experiments only. Model text never becomes executable code.
function experiments() {
  for (const root of document.querySelectorAll('[data-lab]')) {
    const el = (s) => root.querySelector(s),
      all = (s) => [...root.querySelectorAll(s)]
    if (root.dataset.lab === 'contrast') {
      const buttons = all('button'),
        panels = all('article')
      buttons.forEach(
        (b, i) =>
          (b.onclick = () => {
            buttons.forEach((other, k) => other.setAttribute('aria-pressed', String(i === k)))
            panels.forEach((p, k) => (p.hidden = k !== i))
          }),
      )
      buttons[0].click()
      continue
    }
    if (root.dataset.lab === 'growth') {
      const draw = () => {
        const n = Number(el('input').value),
          values = [n, 2 * n - 1, (n * (n - 1)) / 2]
        el('output').textContent = n
        all('.bar').forEach((row, i) => {
          row.querySelector('i').style.width = `${(100 * values[i]) / Math.max(...values)}%`
          row.querySelector('strong').textContent = values[i]
        })
        el('.result').textContent =
          `Если удвоить n до ${2 * n}, проход сделает ${2 * n} шагов (×2), а число пар вырастет с ${values[2]} до ${n * (2 * n - 1)} (×${((2 * (2 * n - 1)) / (n - 1)).toFixed(2)}).`
      }
      el('input').oninput = draw
      draw()
      continue
    }
    const field = el('input'),
      slider = el('input[type=range]'),
      broken = el('select')
    function draw() {
      const a = Array.from(field.value).slice(0, 14)
      slider.max = Math.max(0, a.length - 1)
      const r = Number(slider.value),
        wrong = broken.value === 'wrong'
      const last = new Map()
      let start = 0,
        best = 0,
        previous,
        old = 0,
        ideal = 0,
        reference = 0
      for (let i = 0; i <= r && i < a.length; i++) {
        old = start
        previous = last.get(a[i])
        if (previous !== undefined) {
          start = wrong ? previous + 1 : Math.max(start, previous + 1)
          ideal = Math.max(ideal, previous + 1)
        }
        last.set(a[i], i)
        best = Math.max(best, i - start + 1)
        reference = Math.max(reference, i - ideal + 1)
      }
      const visible = a.slice(start, r + 1),
        ok = visible.length === new Set(visible).size
      el('.cells').replaceChildren(
        ...a.map((x, i) => {
          const cell = document.createElement('span')
          cell.className = i >= start && i <= r ? 'in' : 'out'
          if (i >= start && i <= r && visible.indexOf(x) !== visible.lastIndexOf(x)) cell.classList.add('bad')
          const label = document.createElement('small')
          label.textContent = `${i}${i === start ? ' L' : ''}${i === r ? ' R' : ''}`
          cell.textContent = x === ' ' ? '␣' : x
          cell.append(label)
          return cell
        }),
      )
      el('.line').textContent = wrong ? 'L = last[x] + 1' : 'L = max(L, last[x] + 1)'
      el('.numbers').textContent = `Лучший результат: ${best}   ·   Эталон на этом префиксе: ${reference}`
      el('.result').classList.toggle('bad', !ok)
      el('.result').textContent = !a.length
        ? 'Введи строку.'
        : `${previous === undefined ? 'Символ встречается впервые.' : `Предыдущее вхождение — ${previous}. L: ${old} → ${start}.`} ${ok ? 'В окне нет повторов.' : `Инвариант нарушен: в «${visible.join('')}» есть повтор. Верная граница L = ${ideal}.`}`
      el('.prev').disabled = !r
      el('.forward').disabled = r >= a.length - 1
      el('output').textContent = a.length ? `${r + 1} / ${a.length}` : '0 / 0'
    }
    const reset = () => {
      slider.max = Math.max(0, Array.from(field.value).length - 1)
      slider.value = slider.max
      draw()
    }
    field.oninput = reset
    slider.oninput = draw
    broken.onchange = draw
    el('.prev').onclick = () => {
      slider.stepDown()
      draw()
    }
    el('.forward').onclick = () => {
      slider.stepUp()
      draw()
    }
    el('.reset').onclick = () => {
      field.value = 'abba'
      broken.value = 'wrong'
      reset()
    }
    reset()
  }
}
function experiment(lab, esc) {
  const t = lab.type,
    header = `<aside data-lab="${t}"><small>ЭКСПЕРИМЕНТ</small>`
  if (t === 'contrast')
    return (
      header +
      `<h3>${esc(lab.prompt)}</h3><div class="switch">${lab.cases.map((c) => `<button>${esc(c.label)}</button>`).join('')}</div>${lab.cases.map((c) => `<article><pre>${esc(c.input)}</pre><details><summary>Проверить прогноз</summary><p>${esc(c.explanation)}</p></details></article>`).join('')}</aside>`
    )
  if (t === 'growth')
    return (
      header +
      `<h3>Два указателя или все пары?</h3><p>Предскажи, что вырастет вдвое, а что — почти вчетверо. Сдвинь ползунок.</p><label>Размер n = <output></output><input type="range" min="4" max="100" value="12"></label>${['Один проход · n', 'Окно · до 2n − 1', 'Пары i &lt; j · n(n − 1)/2'].map((label) => `<div class="bar"><span>${label}</span><div><i></i></div><strong></strong></div>`).join('')}<p class="result" aria-live="polite"></p><p>Считаем не секунды, а действия: посещения, перемещения границ непустого окна только вправо или проверки пар. Граница R посещает n позиций, L сдвигается максимум n − 1 раз. Цена одного действия должна быть ограничена.</p></aside>`
    )
  return (
    header +
    `<h3>Что сломает окно без повторов?</h3><p>Найди длину самой длинной подстроки без повторов. Попробуй на последней букве <b>abba</b> убрать max. Почему левая граница отступила?</p><div class="switch"><label>Строка <input type="text" maxlength="14" value="abba" spellcheck="false"></label><label>При повторе <select><option value="ok">Не двигать L назад</option><option value="wrong">Всегда брать last + 1</option></select></label></div><pre class="line"></pre><div class="cells"></div><label>Шаг <output></output><input type="range" min="0" max="3" value="3"></label><div class="switch"><button class="prev">← Шаг</button><button class="forward">Шаг →</button><button class="reset">Контрпример</button></div><p class="numbers"></p><p class="result" aria-live="polite"></p></aside>`
  )
}
module.exports = { experiment, experiments }
