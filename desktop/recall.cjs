// Use only validated lesson content. Model text is escaped on output and never run.
function recall(d, esc) {
  const cards = d.sheet?.length
    ? d.sheet
    : d.sections.map((s) => ({ term: s.title, meaning: s.rule || s.text }))
  return `<section id="recall"><small>БЕЗ ПОДСКАЗКИ</small><h2>Восстанови понятие</h2><p>Прочитай объяснение и назови понятие своими словами. Сверка проверяет только совпадение с формулировкой главы.</p>${cards.map(({ meaning, term }, i) => `<aside><p>${esc(meaning)}</p><label>Карточка ${i + 1} <input type="text" autocomplete="off" placeholder="Твой вариант"></label> <button type="button">Сверить</button> <button type="button">Показать ответ</button><p hidden>${esc(term)}</p><small role="status"></small></aside>`).join('')}</section>`
}
function attachRecall() {
  const norm = (s) => s.trim().replace(/\s+/gu, ' ').toLowerCase().normalize('NFC')
  for (const card of document.querySelectorAll('#recall aside')) {
    const [check, show] = card.querySelectorAll('button'),
      input = card.querySelector('input'),
      answer = card.querySelector('[hidden]'),
      status = card.querySelector('[role=status]')
    const reset = () => {
      answer.hidden = true
      show.textContent = 'Показать ответ'
      status.textContent = ''
    }
    input.oninput = reset
    check.onclick = () => {
      reset()
      status.textContent = !norm(input.value)
        ? 'Сначала введи ответ.'
        : norm(input.value) === norm(answer.textContent)
          ? 'Совпало с главой.'
          : 'Формулировка отличается. Сравни смысл с оригиналом.'
    }
    input.onkeydown = (e) => {
      if (e.key === 'Enter') check.click()
    }
    show.onclick = () => {
      answer.hidden = !answer.hidden
      show.textContent = answer.hidden ? 'Показать ответ' : 'Скрыть ответ'
    }
  }
}
module.exports = { recall, script: `;(${attachRecall.toString()})()` }
