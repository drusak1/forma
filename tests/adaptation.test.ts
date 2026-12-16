import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank, context, type Subject, type Chat, type State } from '../src/domain.ts'
import { approach, lessonMemory } from '../src/adaptation.ts'
import { feedback, guidanceOnly } from '../src/tutor.ts'
import { progressContext, recordProgress } from '../src/progress.ts'
import { shouldObserve, type Attempt } from '../src/learning.ts'
import { estimate, currentUsage, clearUsage, trackUsage } from '../src/usage.ts'
const now = new Date(2026, 10, 20, 10).getTime()
const s: Subject = {
  id: 's',
  name: 'Польский',
  source: '',
  goal: 'Общаться',
  plans: [],
  note: '',
  rule: 'LOCAL_RULE',
  steps: [
    { id: 'a', title: 'Прошедшее время', track: 'Речь', done: false },
    { id: 'b', title: 'Падежи', track: 'Речь', done: false },
  ],
}
const c: Chat = {
  id: 'lesson',
  subject: s.id,
  stepId: 'a',
  title: 'Прошедшее время',
  draft: '',
  date: '2026-11-20',
  messages: [],
}
const a: Attempt = {
  id: 'a1',
  date: c.date,
  turn: 1,
  slot: 0,
  chat: 'old',
  skill: 'Глаголы',
  task: 'Дневник',
  result: 3,
  reason: 'Согласовал форму',
  error: '',
  axes: [1],
}
const old: Chat = {
  ...c,
  id: 'old',
  messages: [{ role: 'user', content: 'Wczoraj byłem w domu.' }],
  summary: 'RELEVANT',
  outcome: 1,
}
const db: State = {
  ...blank(),
  rule: 'GLOBAL_RULE',
  subjects: [{ ...s, attempts: [a, { ...a, id: 'a2', chat: 'other', skill: 'WRONG_SKILL' }] }],
  chats: [
    { ...old, id: 'other', stepId: 'b', summary: 'WRONG_TOPIC' },
    { ...old, id: 'hidden', archived: true, summary: 'HIDDEN' },
    old,
    c,
  ],
}
const user = (content: string) => ({ role: 'user' as const, content })
const assistant = (content: string) => ({ role: 'assistant' as const, content })
test('linked lessons get relevant evidence, not the last unrelated topic, hidden chats or other subjects', () => {
  const raw = context(db, c, '', now, true)[0].content
  assert.match(raw, /RELEVANT/)
  assert.match(raw, /Глаголы/)
  assert.match(raw, /LOCAL_RULE/)
  assert.match(raw, /GLOBAL_RULE/)
  assert.doesNotMatch(raw, /WRONG_TOPIC|HIDDEN|WRONG_SKILL/)
  assert.equal(lessonMemory(db, db.subjects[0], { ...c, stepId: 'removed' }).attempts.length, 0)
  assert.doesNotMatch(
    context(db, { ...c, fresh: true }, '', now, true)[0].content,
    /RELEVANT|Глаголы|WRONG_SKILL/,
  )
})
test('two independent applications allow transfer; one result, old work and repeated tasks do not', () => {
  const choose = (rows: Attempt[]) => approach(s, c, rows, '', now).id
  assert.equal(choose([]), 'direct')
  assert.equal(choose([a]), 'direct')
  assert.equal(choose([a, a]), 'direct')
  const newer = { ...a, task: 'Рассказ' }
  assert.equal(choose([newer, a]), 'transfer')
  assert.equal(choose([newer, { ...a, skill: 'Другой навык' }]), 'direct')
  assert.equal(choose([newer, { ...a, date: '2026-10-01' }]), 'direct')
  assert.equal(choose([{ ...newer, result: 2 }, a]), 'support')
  assert.equal(choose([{ ...newer, result: 2, fixed: true }, a]), 'direct')
  assert.equal(choose([{ ...newer, result: 0, date: '2026-01-01' }]), 'direct')
})
test('reference dialogues: request beats style, hint escalates by changing example, exam and fresh suppress help', () => {
  const styled = { ...s, style: { depth: 2 } }
  for (const [text, expected] of [
    ['', 'depth'],
    ['Больше интуиции', 'intuition'],
    ['Сразу к практике', 'practice'],
    ['Я застрял', 'hint'],
    ['Решаю сам', 'wait'],
    ['Визуализируй схематично', 'visual'],
  ])
    assert.equal(approach(styled, c, [], text, now).id, expected)
  const messages = [user('Я застрял'), assistant('Какой глагол?'), user('Дай одну подсказку')]
  assert.match(context(db, { ...c, messages }, '', now, true)[0].content, /Смени представление/)
  for (const mode of ['exam', 'interview'] as const)
    assert.equal(approach(s, { ...c, mode }, [], 'Покажи пример', now).id, 'check')
  assert.equal(approach(s, { ...c, fresh: true }, [], 'Я застрял', now).id, 'check')
})
test('feedback cannot trigger practice observation, earn credit or auto-close from older evidence', () => {
  for (const text of [...feedback, 'Я застрял', 'Можно подсказку?', 'Сразу к практике', 'Дай решение']) {
    const chat = {
      ...c,
      messages: [
        assistant('Переведи'),
        user('Wczoraj byłem w domu.'),
        assistant('А теперь?'),
        user(text),
        assistant('Ещё пример'),
      ],
    }
    assert.deepEqual(progressContext(chat, s).studentTurns, [2])
    assert.equal(shouldObserve(chat, '{"completedTurns":[4]}', 'task'), false)
    const raw = JSON.stringify({
      plan: [
        { turn: 2, label: 'Форма' },
        { turn: 2, label: 'Применение' },
      ],
      finish: true,
      summary: 'Готово',
      mode: 'practice',
      outcome: 1,
      topic: 100,
    })
    assert.equal(recordProgress(db, chat, raw, now).chats.find((x) => x.id === chat.id)?.outcome, undefined)
  }
  assert.equal(guidanceOnly('Wczoraj byłem w domu.\nПокажи пример'), false)
})
test('usage groups responses by model and effort, missing counts are not billed as zero', () => {
  clearUsage()
  const row = { model: 'test', ms: 200, effort: 'low', tokens: { input: 120, output: 30, cached: 40 } }
  trackUsage(row)
  trackUsage({ ...row, ms: 100, tokens: undefined })
  trackUsage({ ...row, effort: 'medium' })
  const list = currentUsage()
  assert.equal(list.length, 2)
  assert.equal(list[1].count, 2)
  assert.equal(list[1].measured, 1)
  assert.equal(list[1].ms, 300)
  assert.equal(estimate(row.tokens, ['2', '4', '']), undefined)
  assert.equal(estimate(row.tokens, ['2', '4', '1']), 0.00032)
  assert.equal(estimate(row.tokens, ['-1', '4', '2']), undefined)
  clearUsage()
  assert.equal(currentUsage().length, 0)
})
