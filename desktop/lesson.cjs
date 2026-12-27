const graph = require('./graph-lesson.cjs')
const recall = require('./recall.cjs')
const complexity = require('./complexity.cjs')
const { createHash } = require('node:crypto')
const { parseLesson } = require('./lesson-format.cjs')
const { experiment, experiments } = require('./experiments.cjs')
const css = require('node:fs').readFileSync(require('node:path').join(__dirname, 'reading.css'), 'utf8')
const editionCss = `
#models .bar i {background:#188478;border-radius:4px}
#models .bar strong {text-align:right;font-variant-numeric:tabular-nums}
#models label,#recall label,#recall small {display:block;margin:10px 0}
#models select,#recall input {width:100%;margin-top:5px}
#recall button {margin:3px 0}
@media (max-width:480px){#models .bar {grid-template-columns: minmax(78px,32%) 1fr 44px;gap:6px}}
`
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
// Only the packaged controls run. No model content is interpolated into JS, styles or links.
function controls() {
  const steps = [...document.querySelectorAll('.walk li')],
    back = document.querySelector('#back'),
    next = document.querySelector('#next')
  let at = 0
  function show(index) {
    at = index
    steps.forEach((s, i) => (s.hidden = i !== at))
    back.disabled = at === 0
    next.disabled = at === steps.length - 1
    document.querySelector('#count').textContent = `${at + 1} / ${steps.length}`
  }
  back.onclick = () => show(at - 1)
  next.onclick = () => show(at + 1)
  show(0)
  const questions = [...document.querySelectorAll('.question')]
  for (const q of questions) {
    const buttons = [...q.querySelectorAll('button')]
    buttons.forEach(
      (b, i) =>
        (b.onclick = () => {
          const ok = i === Number(q.dataset.correct)
          buttons.forEach((x) => x.removeAttribute('class'))
          b.className = ok ? 'right' : 'wrong'
          q.querySelector('strong').textContent = ok ? 'Верно. ' : 'Пока нет. '
          q.querySelector('p').hidden = false
          document.querySelector('#score').textContent =
            'Верно: ' + questions.filter((x) => x.querySelector('.right')).length + ' из ' + questions.length
        }),
    )
  }
}
function renderLesson(input) {
  const d = parseLesson(input),
    practice = d.editionFormat === 'chapter-1',
    extended = d.editionFormat === 'complexity-1',
    script =
      `(${controls.toString()})();(${experiments.toString()})()` +
      (extended ? complexity.script : practice ? recall.script : '') +
      (d.graphModes ? graph.script : ''),
    hash = createHash('sha256').update(script).digest('base64')
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.title)} · Forma</title>
 <style>${css}${practice || extended ? editionCss : ''}${d.graphModes ? '#graph-demo [hidden]{display:none}#graph-demo label:not([hidden]){display:inline-block;margin:4px 0}#graph-demo label:has(.cost):not([hidden]){display:block}' : ''}</style></head>
 <body><main><header><small>FORMA &nbsp; / &nbsp; ИНТЕРАКТИВНЫЙ УРОК</small><h1>${esc(d.title)}</h1><p>${esc(d.intro)}</p></header>
 <nav class="toc" aria-label="Разделы">${d.sections.map((s, i) => `<a href="#s${i}">${i + 1}. ${esc(s.title)}</a>`).join('')}${d.graphModes ? '<a href="#graph-demo">Опыт на графе</a>' : ''}${practice ? '<a href="#recall">Карточки</a>' : ''}${extended ? '<a href="#models">Лаборатория · 4 опыта</a>' : ''}<a href="#practice">Пример</a><a href="#check">Самопроверка</a>${d.sheet?.length ? '<a href="#sheet">Шпаргалка</a>' : ''}</nav>
 ${d.sections.map((s, i) => `<section id="s${i}"><small>РАЗДЕЛ ${i + 1} / ${d.sections.length}</small><h2>${esc(s.title)}</h2><p>${esc(s.text)}</p>${s.code ? `<pre>${esc(s.code)}</pre>` : ''}${s.lab ? experiment(s.lab, esc) : ''}${s.rule ? `<p class="rule"><b>Запомни. </b>${esc(s.rule)}</p>` : ''}</section>`).join('')}
 ${d.graphModes ? graph.graphLesson(d.graphModes) : ''}${extended ? complexity.models() : practice ? recall.recall(d, esc) : ''}<section id="practice"><h2>Пример по шагам</h2><div class="walk"><ol aria-live="polite">${d.steps.map((step) => `<li>${esc(step)}</li>`).join('')}</ol><nav><button id="back">← Назад</button><small id="count"></small><button id="next">Дальше →</button></nav></div></section>
 <section id="check"><h2>Самопроверка</h2><small id="score" aria-live="polite"></small>${d.quiz.map((q, i) => `<div class="question" data-correct="${q.correct}">${i + 1}. ${esc(q.question)}${q.choices.map((c) => `<button>${esc(c)}</button>`).join('')}<p role="status" hidden><strong></strong>${esc(q.why)}</p></div>`).join('')}</section>
 ${d.sheet?.length ? `<section id="sheet"><h2>Шпаргалка</h2><dl>${d.sheet.map((x) => `<dt>${esc(x.term)}</dt><dd>${esc(x.meaning)}</dd>`).join('')}</dl></section>` : ''}
 <footer>Forma · Материал подготовлен с ИИ. Ответы остаются на этой странице и не меняют прогресс в приложении.</footer></main><script>${script}</script></body></html>`
}
module.exports = { parseLesson, renderLesson }
