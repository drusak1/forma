import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chapterIndex, extraTopics } from '../src/connections.ts'
import type { Reading, Step, Subject } from '../src/domain.ts'
const steps: Step[] = [
  'Основы графов',
  'BFS',
  'DFS',
  'Дейкстра',
  'Куча и Top K',
  'График синуса',
  'Стек',
].map((title, i) => ({ id: String(i), title, track: '', done: false, after: [] }))
const chapter = (title: string, id: string, ...sections: string[]): Reading => ({
  id,
  stepId: id,
  title,
  kind: 'lesson',
  body: JSON.stringify({ sections: sections.map((title) => ({ title })) }),
  at: 0,
})
test('semantic links are symmetric and independent of prerequisites', () => {
  const copy = structuredClone(steps)
  const ids = (i: number) => extraTopics(steps[i], steps).map((l) => l.step.id)
  assert.deepEqual(ids(0), ['1', '2', '3'])
  assert.deepEqual(ids(3), ['0', '1', '4'])
  assert.deepEqual(ids(5), [])
  assert.deepEqual(ids(6), ['2'])
  assert.deepEqual(steps, copy)
})
test('backlinks resolve real sections, including older chapters, and ignore removed chapters and summaries', () => {
  const readings: Reading[] = [
    chapter('Асимптотика', '8', 'Циклы', 'Графы: BFS на пути'),
    chapter('BFS', '1'),
    { ...chapter('DFS', '2'), trashed: true },
    { ...chapter('Дейкстра', '3'), kind: 'summary' },
    chapter('Битовый массив', '9'),
  ]
  const subject = { steps, readings } as Subject
  const links = chapterIndex(subject)
  assert.deepEqual(
    links.fromReading('1').map((r) => [r.id, r.section]),
    [['8', 1]],
  )
  assert.deepEqual(
    links.fromReading('8').map((r) => r.id),
    ['1'],
  )
  assert.equal(links.fromStep(steps[1])[0].section, 1)
  assert.deepEqual(links.fromReading('9'), [])
  readings[1].trashed = true
  assert.deepEqual(chapterIndex(subject).fromReading('8'), [])
  const another = chapterIndex({ readings: [chapter('BFS', '1')] } as Subject)
  assert.deepEqual(another.fromReading('1'), [])
})
test('direct section links work outside of programming', () => {
  const links = chapterIndex({
    readings: [chapter('Падежи', 'a', 'Винительный падеж'), chapter('Винительный падеж', 'b')],
  } as Subject)
  assert.equal(links.fromReading('b')[0].section, 0)
})

test('specific references in prose are links, not ordinary words or quiz spoilers', () => {
  const intro = chapter('Дубликаты', 'a')
  intro.body = JSON.stringify({
    sections: [{ title: 'Память', text: 'Битовый массив ограничен диапазоном. Очередь здесь не нужна.' }],
    quiz: [{ why: 'DFS' }],
  })
  const index = chapterIndex({
    readings: [intro, chapter('Битовые массивы', 'b'), chapter('Очередь', 'c'), chapter('DFS', 'd')],
  } as Subject)
  assert.deepEqual(
    index.fromReading('a').map((x) => x.id),
    ['b'],
  )
  assert.equal(index.fromReading('b')[0].section, 0)
})
