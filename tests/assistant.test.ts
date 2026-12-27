import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, minute, type State } from '../src/domain.ts'
import { request, propose, commitWeeks, interpret, folderHint } from '../src/assistant.ts'
import { taskLines } from '../src/homework.ts'
const db: State = {
    ...blank(),
    subjects: ['Алгоритмы', 'Польский'].map((name, i) => ({
      id: String(i),
      name,
      source: '',
      goal: '',
      plans: [],
      note: '',
      rule: '',
    })),
  },
  today = '2026-03-16'
test('assistant: homework numbers, subject, due and strict structured intents', () => {
  const hw = request('Добавь по польскому ДЗ 1-2-3-4 на завтра', db, today)
  assert(hw.type === 'homework')
  assert.equal(hw.due, '2026-03-17')
  assert.equal(hw.subject, '1')
  assert.equal(taskLines(hw.text).length, 4)
  assert.equal(interpret('{"type":"erase"}', db, today).type, 'ask')
  assert.equal(interpret('{"type":"calendar","days":100}', db, today).type, 'ask')
  assert.equal(folderHint('синк Obsidian file:///Users/me/My%20Books'), '/Users/me/My Books')
  assert.equal(folderHint('file://remote/private'), '')
})
test('assistant: schedule does not replace existing slots, oversubscribe capacity or duplicate completed sessions', () => {
  const slots = [
      { subject: '1', day: 0, minutes: 80 },
      { subject: '0', day: 1, minutes: 40 },
    ],
    d = { ...db, schedules: [{ week: today, limits: Array(7).fill(90), slots }] },
    entries = [{ id: 'one', subject: '0', date: '2026-03-18', ms: 40 * minute, text: '', type: 'manual' }]
  const p = request('я хочу изучать алго 4 раза в неделю по 40 мин', d, today)
  assert(p.type === 'calendar')
  assert.equal(p.subject, '0')
  const suggestions = propose(d, today, entries, p)
  assert.equal(suggestions.length, 4)
  assert.equal(suggestions[0].added.length, 2)
  assert(suggestions[0].added.every((v) => v > 2))
  const next = commitWeeks(d, p, suggestions)
  assert.deepEqual(next.schedules?.at(-1)?.slots.slice(0, 2), slots)
  assert.equal(next.subjects[1], db.subjects[1])
  assert.equal(next.entries, db.entries)
  assert(propose(next, today, entries, p).every((w) => !w.added.length))
  assert.equal(propose(d, today, entries, { ...p, preferred: [0, 1] })[0].missing, 2)
})
test('lesson homework is not a text assignment; distinguish lesson and file numbers', () => {
  const match = request('Добавь PDF файлы на уроки как ДЗ', db, today)
  assert.equal(match.type, 'lessons')
  const follow = request('там типо 10-15', db, today, false, match)
  assert(follow.type === 'lessons' && follow.ambiguous)
  const explicit = request('уроки 10–15', db, today, false, follow)
  assert(explicit.type === 'lessons' && explicit.filter === '10–15')
  const file = request('ДЗ lecutre 1 problems 1', db, today)
  assert(file.type === 'lessons' && file.filter === 'pdf:1')
  assert.equal(request('ДЗ 1-2-3-4', db, today).type, 'homework')
  assert.equal(request('Добавить ДЗ по PDF', db, today, true).type, 'homework')
  assert.equal(request('добавь алго 4 урока в неделю', db, today).type, 'calendar')
})

test('subject changes: inflections without course aliases, independent commands and explicit corrections', () => {
  const subjects = ['Математика · ШАД', 'Алгоритмы', 'Польский', 'Физика'].map((name, i) => ({
      ...db.subjects[0],
      name,
      id: String(i),
    })),
    state = { ...db, subjects }
  const first = request('Добавь PDF из уроков 10-15 по математике как ДЗ', state, today)
  assert(first.type === 'lessons' && first.subject === '0' && first.filter === '10-15')
  const second = request('Добавь по польскому ДЗ 1-2-3-4', state, today, false, first)
  assert(second.type === 'homework' && second.subject === '2' && taskLines(second.text).length === 4)
  const calendar = request('алго 4 раза в неделю', state, today, false, first)
  assert(calendar.type === 'calendar' && calendar.subject === '1')
  const other = request('а теперь по физике', state, today, false, first)
  assert(other.type === 'lessons' && other.subject === '3' && !other.filter)
  const unknown = request('а по экономике', state, today, false, first)
  assert(unknown.type === 'lessons' && !unknown.subject)
  const list = request('Распредели по урокам Sample 150 как ДЗ', state, today)
  const fixed = request('по алгоритмам', state, today, false, list)
  assert(fixed.type === 'lessons' && fixed.subject === '1' && fixed.prompt?.includes('Sample 150'))
  const dup = { ...state, subjects: [...subjects, { ...subjects[0], id: '4', name: 'Математика · школа' }] }
  const ambiguous = request('ДЗ по математике', dup, today)
  assert(ambiguous.type === 'homework' && !ambiguous.subject)
  const qualified = request('ДЗ по математике ШАД', dup, today)
  assert(qualified.type === 'homework' && qualified.subject === '0')
  const mixed = request('Добавь ДЗ по математике и физике', state, today)
  assert(mixed.type === 'homework' && !mixed.subject)
})

test('changing course drops old deadlines and ranges; command payload is not subject context', () => {
  const a = request('Добавь по алго ДЗ из PDF уроков 3-4 на завтра', db, today)
  assert(a.type === 'lessons' && a.due === '2026-03-17')
  const b = request('а по польскому', db, today, false, a)
  assert(b.type === 'lessons' && b.subject === '1' && !b.filter && !b.due)
  const c = request('Распредели по урокам алго задачи из списка как ДЗ\n## Польский\n- Пример', db, today)
  assert(c.type === 'lessons' && c.subject === '0' && c.prompt?.includes('Пример'))
})
