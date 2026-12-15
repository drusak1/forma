const { test } = require('node:test')
const assert = require('node:assert/strict')
const { renderLesson } = require('../desktop/lesson.cjs')
const note = {
  title: 'Пример',
  intro: '</script><img src=x>',
  sections: [{ title: 'Раздел', text: 'a < b' }],
  steps: ['1', '2'],
  quiz: [{ question: 'q', choices: ['a', 'b'], correct: 0, why: 'a' }],
}
test('offline lesson escapes model output and authorizes only the bundled script', () => {
  const html = renderLesson(JSON.stringify(note))
  assert.match(html, /&lt;img/)
  assert.doesNotMatch(html, /<img/)
  assert.equal(html.match(/<script>/g).length, 1)
  assert.match(html, /default-src 'none'/)
})
test('invalid html lesson format or wrong answer index cannot be exported', () => {
  assert.throws(() => renderLesson('<html></html>'))
  assert.throws(() => renderLesson(JSON.stringify({ ...note, quiz: [{ ...note.quiz[0], correct: 2 }] })))
})

test('lesson tolerates nullable fields, formatting, unescaped quotes and invalid optional widgets', () => {
  const { parseLesson } = require('../desktop/lesson-format.cjs')
  const value = JSON.stringify({
    ...note,
    sections: [
      { title: 'Проверка', text: 'Исходный текст', rule: null, lab: null, code: null },
      { title: 'Другой', text: 'Данные', lab: { type: 'unsupported' } },
    ],
    sheet: null,
  }).replace('Исходный текст', 'Исходный "текст"')
  const fixed = parseLesson('Предисловие\n```json\n' + value + '\n```')
  assert.equal(fixed.sections[0].text, 'Исходный "текст"')
  assert.equal(fixed.sections[1].lab, undefined)
  assert.equal(fixed.warnings.length, 2)
  assert.throws(() => parseLesson(JSON.stringify({ ...note, steps: [] })), /steps/)
})
