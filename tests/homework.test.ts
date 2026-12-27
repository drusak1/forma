import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  homeworkRows,
  homeworkShortcut,
  parseAssignment,
  quickDue,
  validDate,
  withAssignment,
  type Homework,
} from '../src/homework.ts'
import { blank, context, type Chat, type Subject } from '../src/domain.ts'
import { recordProgress, reopen } from '../src/progress.ts'
import { parseReview, saveReview } from '../src/wrapup.ts'
const day = '2026-12-16'
const task: Homework = { id: 't', text: 'PRIVATE-TEACHER', source: 'teacher', done: false, created: 3 }
const s: Subject = {
  id: 's',
  name: 'Язык',
  goal: 'Речь',
  source: '',
  note: '',
  plans: [],
  rule: '',
  homework: [task],
}
const chat: Chat = {
  id: 'c',
  subject: s.id,
  title: 'Падежи',
  date: day,
  draft: '',
  messages: [
    { role: 'assistant', content: 'Пример?' },
    { role: 'user', content: 'Widzę kota.' },
    { role: 'assistant', content: 'Итог.' },
  ],
}
const db = { ...blank(), subjects: [s], chats: [chat] }
const report = {
  finish: true,
  homework: 'Придумай две фразы про собаку.',
  outcome: 1,
  summary: 'Верно',
  plan: [
    { label: 'назвать', turn: 2 },
    { label: 'написать', turn: 2 },
  ],
  topic: 100,
}
test('homework shortcuts do not capture questions, dates are local, extractions cannot set a status', () => {
  assert.equal(homeworkShortcut('Помоги с ДЗ: 1'), undefined)
  assert.equal(homeworkShortcut('ДЗ:  упр. 1\nи 2'), 'упр. 1\nи 2')
  assert.equal(quickDue('к пятнице стр. 27', day), '2026-12-18')
  assert.equal(quickDue('на завтра', day), '2026-12-17')
  assert(!validDate('2026-02-29'))
  assert.throws(() => parseAssignment('{"text":"Вопрос","due":"2026-02-29"}'))
  assert.deepEqual(parseAssignment('{"text":"Задача","done":true,"source":"agent"}'), {
    text: 'Задача',
    due: '',
  })
})
test('filters show overdue, upcoming, then undated; no other subjects or archived rows', () => {
  const t = {
    ...s,
    homework: [
      task,
      { ...task, id: '2', source: 'agent' as const, due: '2026-12-20' },
      { ...task, id: '1', due: day },
      { ...task, id: '3', done: true },
    ],
  }
  assert.deepEqual(
    homeworkRows([t, { ...s, archived: true }]).map((x) => x.task.id),
    ['1', '2', 't'],
  )
  assert.equal(homeworkRows([t], 'agent').length, 1)
  assert.equal(homeworkRows([t], 'teacher', 'done').length, 1)
  assert.equal(homeworkRows([t], '', 'all', 'other').length, 0)
  assert(!JSON.stringify(context(db, chat, '')).includes(task.text))
})
test('only a verified lesson close creates one AI assignment, reopening never duplicates or undoes work', () => {
  const run = (r: unknown) => recordProgress(db, chat, JSON.stringify(r), Date.now())
  assert.equal(run({ ...report, finish: false }).subjects[0].homework?.length, 1)
  const result = run(report)
  assert.equal(result.subjects[0].homework?.length, 2)
  const generated = result.subjects[0].homework![0]
  assert.equal(generated.chatId, chat.id)
  assert.equal(generated.source, 'agent')
  assert.equal(generated.done, false)
  assert.deepEqual(result.due, [])
  assert.deepEqual(result.subjects[0].homework![1], task)
  generated.done = true
  const restored = reopen(result, chat.id)
  const again = recordProgress(restored, restored.chats[0], JSON.stringify(report), Date.now())
  assert.deepEqual(again.subjects[0].homework, result.subjects[0].homework)
})
test('manual finish accepts an edited suggestion, omission and repeat do not create assignments', () => {
  const review = parseReview(JSON.stringify(report), chat, s, [])
  assert.equal(review.homework, report.homework)
  const finished = { ...chat, outcome: 1 }
  assert.equal(saveReview(db, finished).subjects[0].homework?.length, 1)
  assert.equal(
    saveReview(db, finished, undefined, undefined, '', '', false, 'Напиши рассказ').subjects[0].homework![0]
      .text,
    'Напиши рассказ',
  )
  assert.equal(parseReview(JSON.stringify({ ...report, repeat: report.homework }), chat, s, []).homework, '')
  assert.equal(withAssignment(s, chat, report.homework), s)
})

import { taskLines, markPart, checklist, checklistProgress, homeworkPace } from '../src/homework.ts'
import { reviewRequest } from '../src/wrapup.ts'
import { assessmentRequest } from '../src/progress.ts'
test('parts split independently, checked rows survive editing and new ones start open', () => {
  const raw = 'надо сделать ридинг часть, врайтинг часть'
  assert.equal(homeworkShortcut(raw), raw)
  assert.equal(homeworkShortcut(raw + '?'), undefined)
  assert.deepEqual(taskLines(raw), ['ридинг часть', 'врайтинг часть'])
  assert.deepEqual(taskLines('Сделать Reading и Writing'), ['Reading', 'Writing'])
  assert.deepEqual(taskLines('Упр. 1, 2, 3 на стр. 27'), [])
  assert.deepEqual(taskLines('1. Повторить слова\n2. Сдать эссе'), ['Повторить слова', 'Сдать эссе'])
  const group = checklist(task, raw),
    partial = markPart(group, 0)
  assert.equal(checklistProgress(partial), '1 из 2')
  assert(!partial.done)
  const edited = checklist(partial, 'врайтинг часть\nридинг часть\nэссе')
  assert.deepEqual(
    edited.items?.map((x) => x.done),
    [false, true, false],
  )
  const done = markPart(partial, 1)
  assert(done.done)
  assert.equal(homeworkRows([{ ...s, homework: [done] }]).length, 0)
  assert(!markPart(done, 0).done)
  assert(!checklist(task, raw, false).items)
  assert.deepEqual(parseAssignment('{"items":["Reading","Writing"],"due":""}'), {
    text: 'Reading\nWriting',
    due: '',
  })
})
test('tutor can wait one or two lessons, then combine actual summaries; teacher homework is separate', () => {
  const lessons = [1, 2, 3].map((n) => ({
    ...chat,
    id: 'lesson' + n,
    summary: 'summary' + n,
    outcome: 1,
    assessedAt: n,
  }))
  const recent = [
    ...lessons,
    { ...lessons[2], id: 'foreign', subject: 'other', summary: 'PRIVATE' },
    { ...lessons[2], id: 'archived', archived: true, summary: 'PRIVATE' },
  ]
  const pace = homeworkPace(s, chat, recent)!
  assert.equal(pace.lessonNumber, 3)
  const isolated = homeworkPace(s, chat, recent, [])!
  assert.equal(isolated.lessonNumber, 3)
  assert.deepEqual(isolated.previous, [])
  assert.deepEqual(
    pace.previous.map((x) => x.summary),
    ['summary2', 'summary3'],
  )
  assert.equal(homeworkPace(s, chat, [])?.lessonNumber, 1)
  assert.equal(homeworkPace(s, chat, lessons.slice(0, 1))?.lessonNumber, 2)
  assert.equal(homeworkPace(s, { ...chat, fresh: true }, recent), undefined)
  const assigned = withAssignment(s, lessons[1], 'Reading: разберите рассказ\nWriting: сочините продолжение')
  assert.equal(assigned.homework![0].items?.length, 2)
  assert.equal(homeworkPace(assigned, chat, recent)?.lessonNumber, 2)
  const requests = [
    reviewRequest(chat, s, [], undefined, recent),
    assessmentRequest(chat, s, { ...db, chats: recent }),
    context({ ...db, chats: [chat, ...recent] }, chat, ''),
  ]
  for (const messages of requests) {
    const sent = JSON.stringify(messages)
    assert.match(sent, /summary2/)
    assert.doesNotMatch(sent, /PRIVATE/)
  }
})

test('weekly practice rolls once after deadline; old progress is preserved across year boundaries', async () => {
  const { rollWeeklyHomework } = await import('../src/homework.ts')
  const repeated: Homework = {
    ...task,
    weekly: true,
    due: '2026-12-27',
    items: [
      { text: 'part A', done: true },
      { text: 'part B', done: false },
    ],
  }
  const courses = [{ ...s, homework: [repeated] }]
  assert.equal(rollWeeklyHomework(courses, '2026-12-27'), courses)
  const next = rollWeeklyHomework(courses, '2026-12-28')
  const [fresh, old] = next[0].homework!
  assert.equal(fresh.due, '2027-01-03')
  assert.equal(fresh.weekly, true)
  assert.notEqual(fresh.id, old.id)
  assert.equal(old.weekly, undefined)
  assert.deepEqual(old.items, repeated.items)
  assert.deepEqual(
    fresh.items?.map((i) => i.done),
    [false, false],
  )
  assert.equal(rollWeeklyHomework(next, '2027-01-03'), next)
  const later = rollWeeklyHomework(next, '2027-01-28')
  assert.equal(later[0].homework?.length, 3)
  assert.equal(later[0].homework?.[0].due, '2027-01-31')
  const completed = [{ ...s, homework: [{ ...task, weekly: true, due: '2026-12-27', done: true }] }]
  const rows = rollWeeklyHomework(completed, '2026-12-28')[0].homework!
  assert.equal(rows[1].done, true)
  assert.equal(rows[0].done, false)
})

import { parsePractice, practiceRequest } from '../src/homework.ts'
test('direct practice requests use the goal, wish and tasks even before the last 12 turns, never other lessons or teacher homework', () => {
  const lesson = {
    ...chat,
    draft: 'PRIVATE-DRAFT',
    fresh: true,
    messages: [
      { role: 'assistant' as const, content: 'PRIVATE-OLD', task: 'Доказательство про окно' },
      ...Array(14).fill(chat.messages[1]),
    ],
    taskGroups: [{ name: 'Первая задача', turns: [2] }],
  }
  const req = practiceRequest(
    { ...s, note: 'PRIVATE-NOTE' },
    lesson,
    ' Дай 5 новых задач как на собеседовании ',
    'Черновик',
  )
  const data = JSON.parse(req[1].content)
  assert.equal(data.wish, 'Дай 5 новых задач как на собеседовании')
  assert.equal(data.previous, 'Черновик')
  assert.equal(data.goal, s.goal)
  assert.equal(data.messages.length, 12)
  assert.deepEqual(data.covered, ['Доказательство про окно', 'Первая задача'])
  assert.doesNotMatch(JSON.stringify(req), /PRIVATE|alreadyAssigned|pendingAI/)
  assert.match(req[0].content, /3 разные практические задачи/)
  assert.throws(() => practiceRequest(s, { ...chat, subject: 'other' }, 'test'))
})
test('practice refuses duplicates, retains a compound condition per line and saves long requests intact', () => {
  const old = 'Доказать корректность обхода графа.'
  const lesson = {
    ...chat,
    outcome: 1,
    messages: [{ role: 'assistant' as const, content: `Задание:\n${old}` }],
  }
  const answer = (items: string[]) => JSON.stringify({ items })
  assert.throws(() => parsePractice(answer([old]), lesson), /duplicate/)
  assert.throws(() => parsePractice(answer(['Найти цикл.', '2. найти цикл']), lesson), /duplicate/)
  assert.throws(() => parsePractice(answer(['Найти цикл.']), lesson, 'Найти цикл.'), /duplicate/)
  assert.throws(() => parsePractice(answer([]), lesson))
  assert.throws(() => parsePractice(answer(Array(11).fill('Найти цикл')), lesson), /size/)
  assert.throws(() => parsePractice(JSON.stringify({ text: 'Найти цикл', due: '2026-12-24' }), lesson))
  const lines = Array.from(
    { length: 5 },
    (_, i) => `Задача ${i}; написать код и проверить ответ. ` + 'X'.repeat(250),
  )
  const result = parsePractice(answer(lines), lesson)
  const done = saveReview(db, lesson, undefined, undefined, '', '', false, result)
  const saved = done.subjects[0].homework![0]
  assert.equal(saved.text, lines.join('\n'))
  assert.deepEqual(
    saved.items?.map((i) => i.text),
    lines,
  )
  assert.equal(done.subjects[0].homework![1], task)
})
