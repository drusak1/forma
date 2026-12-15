import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blank,
  minute,
  local,
  shift,
  clash,
  midnight,
  monday,
  totals,
  start,
  stop,
  weekStats,
  context,
  pick,
  split,
  type Entry,
  type Subject,
  type Chat,
} from '../src/domain.ts'
const day = '2026-12-14',
  at = midnight(day),
  s: Subject = {
    id: 'a',
    name: 'Алгоритмы',
    goal: 'LC',
    plans: [{ week: day, days: 4, minutes: 30 }],
    source: 'УНИКАЛЬНЫЙ_ИСТОЧНИК',
    note: 'секрет',
    rule: 'правило',
  }
const entry = (n: number, m: number, subject = 'a'): Entry => ({
  id: crypto.randomUUID(),
  date: shift(day, n),
  ms: m * minute,
  type: 'практика',
  text: '',
  subject,
})
const create = (subject: string): Chat => ({
  id: subject,
  subject,
  date: day,
  title: 'урок',
  messages: [],
  draft: '',
})
test('120/120 minutes but three qualifying days', () => {
  const a = weekStats(s, day, [
    entry(0, 20),
    entry(0, 10),
    entry(2, 45),
    entry(4, 15),
    entry(5, 30),
    entry(1, 80, 'b'),
  ])
  assert.equal(a.days, 3)
  assert.equal(a.ms, 120 * minute)
  assert.equal(a.met, false)
  assert.equal(weekStats(s, day, [entry(6, 120)]).days, 1)
  assert.equal(monday(shift(day, 6)), day)
})
test('short sessions, separate subjects, plan changes and next step', () => {
  const rows = [entry(0, 15), entry(0, 15), entry(1, 30), entry(4, 30), entry(5, 30)]
  const v = { ...s, plans: [...s.plans, { week: shift(day, 7), days: 1, minutes: 5 }] }
  assert.equal(weekStats(v, day, rows).days, 4)
  rows[1].ms = 10 * minute
  assert.equal(weekStats(v, day, rows).days, 3)
  assert.equal(pick({ ...blank(), subjects: [s] }, day, rows).stats.left, 5)
})
test('timer switch preserves subject and ignores pauses', () => {
  let d = { ...blank(), chats: [create('a'), create('b')] }
  d = start(d, 'a', at)
  d = stop(d, at + 30 * minute)
  d = start(d, 'b', at + 35 * minute)
  d = stop(d, at + 50 * minute)
  assert.equal(totals(d.entries)[day], 45 * minute)
  assert.equal(totals(d.entries, 'a')[day], 30 * minute)
  assert.equal(stop(d, at + 60 * minute).entries.length, 2)
})
test('midnight and overlap checks', () => {
  const e = { ...entry(0, 20), start: midnight(shift(day, 1)) - 10 * minute }
  assert.deepEqual(
    split(e).map((x) => x.ms),
    [10 * minute, 10 * minute],
  )
  assert.equal(clash(e, entry(1, 5)), 'maybe')
  assert.equal(clash(e, { ...entry(1, 5), start: e.start + 20 * minute }), false)
  assert.equal(clash(e, { ...entry(1, 20), start: e.start + minute }), 'yes')
  assert.equal(local(at), day)
})
test('context isolates subjects and clears fresh repeat', () => {
  const c = create('a'),
    db = {
      ...blank(),
      chats: [
        { ...create('b'), outcome: 2, summary: 'чужое' },
        { ...create('a'), id: 'old', outcome: 2, summary: 'СЕКРЕТ_УРОКА' },
      ],
      subjects: [s],
    }
  const normal = JSON.stringify(context(db, c, s.note))
  assert.match(normal, /СЕКРЕТ_УРОКА/)
  assert.doesNotMatch(normal, /чужое/)
  const fresh = JSON.stringify(context(db, { ...c, fresh: true }, s.note))
  assert.doesNotMatch(fresh, /секрет|УНИКАЛЬНЫЙ_ИСТОЧНИК|СЕКРЕТ_УРОКА|чужое/)
  assert.match(fresh, /правило/)
})
import { readSteps } from '../src/domain.ts'
test('route preview: only explicit unchecked topics outside code blocks', () => {
  const steps = readSteps(
    '## Фундамент\n- [ ] Рекурсия\n```\n- [ ] Пример\n```\n## Практика\n- [x] Прошли\n- [ ] Графы',
  )
  assert.deepEqual(
    steps.map((x) => [x.title, x.track]),
    [
      ['Рекурсия', 'Фундамент'],
      ['Графы', 'Практика'],
    ],
  )
})

import { activeMethod, methodRequest } from '../src/method.ts'
test('legacy category no longer decides how a subject is taught', () => {
  const goal = 'Писать записки о денежной политике на английском',
    subject = { ...s, name: 'Экономика', goal }
  const old = { ...subject, kind: 0 },
    modern = { ...blank(), subjects: [subject] }
  const original = context(modern, create('a'), '')
  assert.deepEqual(context({ ...modern, subjects: [old] }, create('a'), ''), original)
  assert.match(original[0].content, /денежной политике/)
  assert.doesNotMatch(original[0].content, /IELTS Academic Writing/)
})
test('method generator only gets selected subject, rules, materials and completed summaries', () => {
  const course = {
    ...s,
    name: 'English',
    goal: 'Писать деловые письма',
    method: { text: 'МЕТОД_А', goal: 'Писать деловые письма' },
  }
  const db = {
    ...blank(),
    rule: 'ОБЩЕЕ',
    subjects: [course, { ...s, id: 'b', name: 'ДРУГОЙ' }],
    chats: [
      { ...create('b'), outcome: 2, summary: 'ЧУЖОЕ' },
      { ...create('a'), summary: 'НЕЗАВЕРШЕННОЕ' },
      { ...create('a'), outcome: 0, summary: 'ИТОГ', draft: 'ЧЕРНОВИК' },
    ],
  }
  const request = methodRequest(db, course)
  assert.match(request[0].content, /Примеры проектирования/)
  const data = JSON.parse(request[1].content)
  assert.deepEqual(data.summaries, ['ИТОГ'])
  assert.deepEqual(data.preferences, ['ОБЩЕЕ', 'правило'])
  assert.equal(data.materials, s.source)
  assert.doesNotMatch(request[1].content, /секрет|ЧУЖОЕ|ДРУГОЙ|ЧЕРНОВИК|НЕЗАВЕРШЕННОЕ/)
  assert.match(context(db, create('a'), '')[0].content, /МЕТОД_А/)
  assert.doesNotMatch(context(db, create('b'), '')[0].content, /МЕТОД_А/)
  const next = { ...course, goal: 'Понимать научную литературу' }
  assert.equal(activeMethod(next), undefined)
  assert.doesNotMatch(context({ ...db, subjects: [next] }, create('a'), '')[0].content, /МЕТОД_А/)
})
import { mergeSteps, parseProposal, planRequest, routeStats, stepForChat } from '../src/plan.ts'
test('route: preserve checked topics on import, distinguish sections, handle empty and finished plans', () => {
  const raw = '```markdown\n## База\n- [ ] Функции\n- [ ] Функции\n## Практика\n- [ ] Функции\n```'
  const parsed = parseProposal(raw),
    existing = { ...parsed[0], id: 'first', done: true }
  const steps = mergeSteps([existing], parsed)
  assert.equal(steps.length, 2)
  assert.equal(steps[0], existing)
  assert.equal(routeStats(steps).percent, 50)
  assert.equal(routeStats(steps).next, steps[1])
  assert.equal(routeStats([]).percent, 0)
  assert.equal(routeStats([existing]).next, undefined)
  assert.equal(stepForChat({ ...s, steps }, { ...create('a'), title: 'Функции' }), undefined)
  assert.equal(stepForChat({ ...s, steps }, { ...create('a'), title: 'Мой урок', stepId: 'first' }), existing)
  const data = JSON.parse(
    planRequest({ ...blank(), subjects: [s] }, s, steps, day, 'Больше практики')[1].content,
  )
  assert.equal(data.focus, 'Больше практики')
  assert.deepEqual(data.weekly, { days: 4, minutes: 30 })
  assert.equal(data.existing[0].done, true)
  assert.ok(!('notes' in data))
})
import { suggestions } from '../src/extract.ts'
test('answer: distinguish unchecked proposals, previously completed work and next lesson; ignore code and duplicates', () => {
  const done = { id: 'old', track: 'База', title: 'Инвариант', done: false }
  const rows = suggestions(
    '## Итог занятия\n- [x] Инвариант.\n- [x] Ещё задача\n- [ ] ИНВАРИАНТ\n- [ ] Алгоритм\n```\n- [ ] Не добавлять\n```\n**Следующее занятие:** Оценка сложности',
    [done],
  )
  assert.deepEqual(
    rows.map((x) => [x.step.title, x.step.done, x.existing?.id, x.next]),
    [
      ['Инвариант.', true, 'old', false],
      ['Ещё задача', true, undefined, false],
      ['Алгоритм', false, undefined, false],
      ['Оценка сложности', false, undefined, true],
    ],
  )
  assert.equal(done.done, false)
})

import { timeReport, tutorMessage } from '../src/timing.ts'
import { saveReview, parseReview } from '../src/wrapup.ts'
test('task timer counts only running intervals between request and response, not pauses or model delay', () => {
  const chat = create('a')
  const activity = [
    { ...entry(0, 4), chat: 'a', start: at },
    { ...entry(0, 6), chat: 'a', start: at + 10 * minute },
  ]
  chat.messages = [
    tutorMessage('Проверь\n<!--forma-task: LC 1-->', at + minute),
    { role: 'user', content: 'Ответ', at: at + 11 * minute },
    tutorMessage('Что поменять?\n<!--forma-task: LC 1-->', at + 13 * minute),
    { role: 'user', content: 'Готово', at: at + 14 * minute },
  ]
  assert.equal(chat.messages[0].content, 'Проверь')
  assert.deepEqual(timeReport(chat, activity), {
    lessonSeconds: 600,
    turns: [
      { turn: 2, seconds: 240, task: 'LC 1' },
      { turn: 4, seconds: 60, task: 'LC 1' },
    ],
    tasks: [{ name: 'LC 1', seconds: 300 }],
  })
  const payload = context({ ...blank(), subjects: [s], entries: activity }, chat, '')
  assert.match(payload[0].content, /"seconds":300/)
})
test('review never invents time for legacy chats or attributes the same interval twice', () => {
  const chat = create('a'),
    e = [{ ...entry(0, 5), chat: 'a', start: at }]
  const raw = JSON.stringify({
    summary: 'итог',
    outcome: 1,
    taskGroups: [
      { name: 'A', turns: [0, 1, 2, 2, 9] },
      { name: 'B', turns: [2] },
    ],
  })
  chat.messages = [
    { role: 'assistant', content: 'Задача' },
    { role: 'user', content: 'ответ' },
  ]
  assert.deepEqual(parseReview(raw, chat, s, e).taskGroups, [])
  chat.messages[0].at = at
  chat.messages[1].at = at + minute
  assert.deepEqual(parseReview(raw, chat, s, e).taskGroups, [{ name: 'A', turns: [2] }])
})
test('one confirmation saves the note, next topic, result and review exactly once', () => {
  const step = { id: 'step', title: 'Проверка', track: 'Темы', done: false },
    chat = { ...create('a'), stepId: 'step' }
  const state = { ...blank(), subjects: [{ ...s, steps: [step] }], chats: [chat] },
    c = { ...chat, outcome: 2, summary: 'итог' }
  const due = {
    id: 'due',
    subject: 'a',
    chat: 'a',
    title: 'повтор',
    date: day,
    moves: 0,
    done: false,
    fresh: true,
  }
  const result = saveReview(state, c, due, step, 'важно', 'Следующее')
  assert.equal(result.subjects[0].steps?.[0].done, true)
  assert.equal(result.subjects[0].steps?.[1].title, 'Следующее')
  assert.match(result.subjects[0].note, /важно/)
  assert.equal(result.due.length, 1)
  assert.equal(saveReview(result, c, due, step, 'важно', 'Следующее'), result)
})

test('route: self-check, reminder and nested cheat sheet bullets never become suggested topics', () => {
  const rows = suggestions(
    `- [ ] Я правильно понял условие?
## 14. Краткая шпаргалка перед каждой задачей
- [ ] Проверить пример
### Подготовка
- [x] Выбрать алгоритм
**Следующее занятие:** Инварианты
## План
- [ ] Амортизация`,
    [],
  )
  assert.deepEqual(
    rows.map((x) => x.step.title),
    ['Инварианты', 'Амортизация'],
  )
})
import { recordProgress, reopen, splitProgress, lessonPercent } from '../src/progress.ts'
import { sameTopic } from '../src/extract.ts'
const diag = { id: 'one', title: 'Две задачи для выявления пробелов', track: 'Диагностика', done: false }
const second = {
  id: 'two',
  title: 'Обосновать временную и пространственную сложность трёх решений на основе теории MIT 6.006.',
  track: 'Диагностика',
  done: false,
}
const progressChat: Chat = {
  ...create('a'),
  stepId: diag.id,
  messages: [
    { role: 'assistant', content: 'Easy' },
    { role: 'user', content: 'Решил Easy за 5 минут' },
    { role: 'assistant', content: 'Medium' },
    { role: 'user', content: 'Решил Medium после подсказки' },
    { role: 'assistant', content: 'Подведём итоги' },
  ],
}
const record = {
  plan: [
    { label: 'Easy', turn: 2 },
    { label: 'Medium', turn: 4 },
  ],
  mode: 'diagnostic',
  finish: true,
  summary: 'Обе задачи проверены',
  note: 'Пробелы',
  topic: 100,
  outcome: 2,
}
const progressState = start(
  { ...blank(), subjects: [{ ...s, steps: [diag, second] }], chats: [progressChat] },
  'a',
  at,
)
test('diagnostic completion stops timer, advances a single existing step, schedules repeat and reopens without deleting history', () => {
  const result = recordProgress(progressState, progressChat, JSON.stringify(record), at + 10000)
  assert.equal(result.timer, undefined)
  assert.equal(result.entries[0].ms, 10000)
  assert.equal(result.subjects[0].readings?.length, 1)
  assert.equal(result.due.length, 1)
  assert.equal(result.subjects[0].note, s.note)
  assert.equal(result.subjects[0].steps?.length, 2)
  assert.equal(pick(result, day, result.entries).title, second.title)
  assert.equal(recordProgress(result, progressChat, JSON.stringify(record), at), result)
  const restored = reopen(result, 'a')
  assert.equal(restored.subjects[0].steps?.[0].done, false)
  assert.equal(restored.chats[0].outcome, undefined)
  assert.equal(restored.due.length, 0)
  assert.equal(restored.chats[0].messages.length, 5)
})
test('no automatic completion for a draft, malformed progress, unverified references, new assignment or assisted practice', () => {
  for (const [c, raw] of [
    [{ ...progressChat, draft: 'ещё вопрос' }, JSON.stringify(record)],
    [progressChat, '{'],
    [progressChat, JSON.stringify({ ...record, mode: 'practice' })],
    [
      progressChat,
      JSON.stringify({
        ...record,
        plan: [
          { label: 'один', turn: 1 },
          { label: 'два', turn: 4 },
        ],
      }),
    ],
    [
      {
        ...progressChat,
        messages: [...progressChat.messages, { role: 'assistant', content: 'решай', task: 'Другая' }],
      },
      JSON.stringify(record),
    ],
  ] as [Chat, string][]) {
    const r = recordProgress(progressState, c, raw, at)
    assert.equal(r.chats[0].outcome, undefined)
    assert.equal(r.subjects[0].steps?.[0].done, false)
    assert.ok(r.timer)
    assert.equal(r.due.length, 0)
  }
})
test('lesson % and topic % are independent; partial topic survives next session; tutor text excludes status', () => {
  const raw = JSON.stringify({ ...record, topic: 60, outcome: 1, mode: 'practice' })
  const parts = splitProgress(`Итог\n<forma-progress>${raw}</forma-progress>`)
  assert.equal(parts.text, 'Итог')
  const result = recordProgress(progressState, progressChat, parts.raw, at)
  assert.equal(lessonPercent(result.chats[0].progress!), 100)
  assert.equal(result.subjects[0].steps?.[0].partial, 60)
  assert.equal(result.subjects[0].steps?.[0].done, false)
  assert.equal(pick(result, day, []).title, diag.title)
})
test('match existing MIT lesson despite morphology, keep other course numbers', () => {
  const extra = 'Обоснование временной и пространственной сложности трёх решений на основе теории MIT 6.006.'
  assert.ok(sameTopic(second.title, extra))
  assert.ok(!sameTopic(second.title, extra.replace('006', '046')))
  assert.equal(suggestions('Следующее занятие: ' + extra, [second])[0].existing?.id, second.id)
})
import { assessmentRequest } from '../src/progress.ts'
test('numbered assessment retains the entire 41k diagnostic; empty unrelated chats do not displace next topic', () => {
  const long = {
    ...progressChat,
    messages: progressChat.messages.map((m, i) => ({
      ...m,
      content: m.content + 'x'.repeat(i === 4 ? 23000 : 5000),
    })),
  }
  const input = JSON.parse(assessmentRequest(long, s, progressState)[1].content)
  assert.deepEqual(
    input.messages.map((m: { turn: number }) => m.turn),
    [1, 2, 3, 4, 5],
  )
  assert.equal(input.messages[0].content, long.messages[0].content)
  assert.equal(input.messages[4].content, long.messages[4].content)
  assert.equal(pick({ ...progressState, timer: undefined, chats: [create('a')] }, day, []).title, diag.title)
})
