const test = require('node:test'),
  a = require('node:assert/strict'),
  { exercises } = require('../desktop/sheet.cjs')
test('numbering across pages, no fake count from a footer, decimal, fragmented matrix or gap', () => {
  const numbers = (...pages) => exercises(pages).map((x) => x.n)
  a.deepEqual(numbers('Задачи:\n17. Условие\n2.\n3.14', '18. Текст \uf8f7 19. Новая задача'), [17, 18, 19])
  a.deepEqual(numbers('## Problem 1: Training\n## Problem 2: Loss'), [1, 2])
  a.deepEqual(numbers('Задание №1: Найди\n2) Измени'), [1, 2])
  a.deepEqual(numbers('1. a\n3. b'), [])
  a.deepEqual(numbers('1. a\n1. b'), [])
  a.deepEqual(numbers('no visible numbers'), [])
})
