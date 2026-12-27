import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitProgress, repairProgressLeaks } from '../src/progress.ts'
import { tutorMessage } from '../src/timing.ts'
import { blank, type State } from '../src/domain.ts'
const visible = 'Сколько раз выполнится `count += 1`?',
  raw = JSON.stringify({
    plan: [
      { label: 'Посчитать сумму', turn: 1 },
      { label: 'Проверить ответ', turn: 0 },
    ],
    topic: 20,
    reason: 'Сумма построена',
    finish: false,
    completedTurns: [1],
  }),
  task = '<!--forma-task: Сумма-->'
test('progress tag and task comment may mix; keep visible text, assessment and timing', () => {
  for (const block of [
    `<forma-progress>${raw}</forma-progress>`,
    `<!--forma-progress>${raw}</forma-progress>`,
    `<!-- forma-progress: ${raw} -->`,
    `<!-- <forma-progress>${raw}</forma-progress> -->`,
    `\x60\x60\x60xml\n<!--forma-progress>${raw}</forma-progress>\n\x60\x60\x60`,
  ]) {
    const parts = splitProgress(visible + '\n\n' + block + '\n' + task)
    assert.equal(parts.raw, raw)
    assert.deepEqual(tutorMessage(parts.text, 42), {
      role: 'assistant',
      content: visible,
      task: 'Сумма',
      at: 42,
    })
  }
  const prose = 'Обычный JSON: {"plan":[]}. <!-- иной комментарий -->\n```py\nprint(1)\n```'
  assert.equal(splitProgress(prose).text, prose)
  assert.deepEqual(splitProgress(visible + '\n<!--forma-progress>' + raw), { text: visible, raw: undefined })
  assert.deepEqual(splitProgress(visible + '\n<!--forma-progress>' + raw + '\n' + task), {
    text: visible + '\n' + task,
    raw: undefined,
  })
  const twice = `<forma-progress>${raw}</forma-progress>`
  assert.deepEqual(splitProgress(visible + twice + twice), { text: visible, raw: undefined })
})
test('repair only tutor messages, keep task, draft and timer and never replay a stale score', () => {
  const content = visible + '\n<!--forma-progress>' + raw + '</forma-progress>'
  const s = {
    ...blank(),
    subjects: [{ id: 'course', steps: [{ id: 'step', title: 'Пример', partial: 0 }] }],
    chats: [
      {
        id: 'c',
        subject: 'course',
        stepId: 'step',
        draft: 'черновик',
        messages: [
          { role: 'user', content: 'мое решение' },
          { role: 'assistant', content, at: 12, task: 'Сумма' },
        ],
      },
    ],
    timer: { chat: 'c' },
  } as unknown as State
  const fixed = repairProgressLeaks(s)
  assert.equal(fixed.chats[0].messages[1].content, visible)
  assert.equal(fixed.chats[0].messages[1].task, 'Сумма')
  assert.equal(fixed.chats[0].draft, 'черновик')
  assert.equal(fixed.chats[0].progress?.topic, 20)
  assert.equal(fixed.subjects[0].steps?.[0].partial, 20)
  assert.equal(fixed.timer, s.timer)
  assert.equal(fixed.chats[0].outcome, undefined)
  assert.equal(repairProgressLeaks(fixed), fixed)
  const later = structuredClone(s)
  later.chats[0].messages.push({ role: 'user', content })
  const old = repairProgressLeaks(later)
  assert.equal(old.chats[0].messages[1].content, visible)
  assert.equal(old.chats[0].messages[2].content, content)
  assert.equal(old.chats[0].progress, undefined)
})
