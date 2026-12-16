import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roleForFile, suggestFiles } from '../src/obsidian.ts'
test('Obsidian suggestions normalize names, use folder titles, and never select ambiguous topics', () => {
  const steps = ['Big O', 'Prefix sum', 'Basics', 'Basics'].map((title, i) => ({
    id: String(i),
    title,
    track: 'test',
    done: false,
  }))
  const names = [
    'notes/01 Big-O.md',
    'prefix sum/Задачи.pdf',
    'Basics.md',
    'Big O Prefix Sum.md',
    'notes/Prefix.md',
    'Prefix sum/Практика/Ответы.md',
  ]
  const rows = suggestFiles(
    {
      token: 't',
      folder: 'course',
      skipped: 0,
      rows: names.map((name) => ({ name, token: name, attached: {} })),
    },
    steps,
  )
  assert.deepEqual(
    rows.map((x) => x.step),
    ['0', '1', '', '', '', '1'],
  )
  assert.ok(rows.every((x) => !x.checked))
  assert.equal(rows[1].role, 'practice')
  assert.equal(rows[5].role, 'solution')
  assert.equal(roleForFile('Ćwiczenia/1.md'), 'practice')
  assert.equal(roleForFile('Zadania/Rozwiązania.pdf'), 'solution')
})
