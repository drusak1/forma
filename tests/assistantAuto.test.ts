import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, uid, type State } from '../src/domain.ts'
import { request } from '../src/assistant.ts'
import { execute, inverse } from '../src/assistantAuto.ts'
const today = '2026-03-16',
  db: State = {
    ...blank(),
    subjects: ['Алгоритмы', 'Польский'].map((name) => ({
      id: uid(),
      name,
      goal: '',
      source: '',
      plans: [],
      note: '',
      rule: '',
      steps: [{ id: uid(), title: 'Graphs', track: 'Basics', done: false }],
    })),
  }
const offline = async () => {
  throw Error('Unexpected request')
}
const run = (q: string, d = db) => execute(q, request(q, d, today), d, today, [], [], offline)
test('direct mode: questions, ambiguous requests, negation, dates and previews do not execute', async () => {
  for (const q of [
    'ДЗ по алго?',
    'ДЗ на завтра',
    'Добавь ДЗ 1-2-3',
    'Не добавляй ДЗ 4 по алго',
    'Предложи алго 3 раза в неделю',
    'Добавь ДЗ по алго на уроки 10-15 или 16',
    'Удали все ДЗ по польскому',
    'Запланируй алго 4 раза в неделю по 300 минут',
    'Добавь по алго ДЗ 10-15 по урокам',
    'Покажи домашку по алго',
    'Синк Obsidian file:///private/some-folder',
    'Добавь ДЗ по алго и алго 4 раза в неделю',
  ])
    assert.equal(await run(q), undefined, q)
})
test('direct mode: no duplicates; undo does not roll back notes or newer progress', async () => {
  const q = 'Добавь по польскому ДЗ 1-2-3-4 на завтра',
    r = await run(q)
  assert.ok(r?.update)
  const d = r.update(db)
  const t = d.subjects[1].homework![0]
  assert.equal(t.items?.length, 4)
  assert.equal(t.due, '2026-03-17')
  assert.equal((await run(q, d))?.update, undefined)
  const op = inverse(db, d, 'task')
  const edit = { ...d, rule: 'another setting' }
  assert.deepEqual(op.restore(edit), { ...db, rule: 'another setting' })
  assert.throws(() =>
    op.restore({ ...d, subjects: [db.subjects[0], { ...d.subjects[1], homework: [{ ...t, done: true }] }] }),
  )
})
test('direct mode: undo restores both calendar and subject goals', async () => {
  const q = 'Хочу изучать алго 4 раза в неделю по 30 минут',
    r = await run(q)
  assert.ok(r?.update)
  const d = r.update(db)
  assert.equal(d.schedules?.length, 4)
  assert.equal(d.subjects[0].plans[0].minutes, 30)
  assert.deepEqual(inverse(db, d, 'calendar').restore(d), db)
  assert.equal((await run(q, d))?.update, undefined)
})
test('direct mode: local and AI batches, ambiguous mapping and invalid answers cannot partially write', async () => {
  const q = 'Распредели по урокам алго задачи из списка как ДЗ\n## Graphs\n- A\n- B'
  const d = (await run(q))!.update!(db)
  assert.equal(d.subjects[0].homework?.[0].items?.length, 2)
  const text = q.replace('Graphs', 'Other')
  assert.equal(await run(text), undefined)
  await assert.rejects(
    execute(
      text,
      request(text, db, today),
      db,
      today,
      [],
      [],
      async () => ({ answer: '{"lessons":[1,99]}' }),
      'test',
    ),
  )
  const mapped = await execute(
    text,
    request(text, db, today),
    db,
    today,
    [],
    [],
    async () => ({ answer: '{"lessons":[1,1]}' }),
    'test',
  )
  assert.ok(mapped?.update)
})
test('direct mode: PDF-only does not include unrelated materials, sync only reuses selected directory', async () => {
  const q = 'Добавь все PDF из уроков алго как ДЗ',
    link = {
      step: db.subjects[0].steps![0].id,
      number: 1,
      title: 'T',
      item: 'x',
      assigned: false,
      available: true,
    },
    row = { label: 'practice', name: 'task.pdf', links: [link] }
  const r = await execute(q, request(q, db, today), db, today, [], [], async (_op, data: any) => {
    if (data.op === 'list') return { lessonTasks: [row, { ...row, name: 'notes.txt' }] }
    assert.deepEqual(data.groups, [['x']])
    return { homeworkFiles: [{ id: uid(), name: row.name }] }
  })
  assert.equal(r?.update?.(db).subjects[0].homework?.length, 1)
  const sync = 'Синк Obsidian'
  const actions: string[] = []
  const x = await execute(sync, request(sync, db, today), db, today, [], [], async (_op, data: any) => {
    actions.push(data.op)
    return { value: '' }
  })
  assert.equal(x, undefined)
  assert.deepEqual(actions, ['folder'])
})

test('number lists are not dates; do not silently assume an ambiguous deadline', async () => {
  assert.ok((await run('Добавь по алго ДЗ 1-2-3-4'))?.update)
  assert.equal(await run('Добавь по алго ДЗ 1-2-3-4 до 25.12'), undefined)
})
