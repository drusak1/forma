import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chapterSource } from '../src/chapter.ts'
import type { Chat } from '../src/domain.ts'

test('lesson preserves role, order and both ends of a long turn within the source budget', () => {
  const chat = {
    messages: [
      { role: 'user', content: 'Начало' },
      { role: 'assistant', content: 'Введение' + 'я'.repeat(500) + 'Вывод' },
      { role: 'user', content: 'А биты?' },
    ],
  } as Chat
  assert.equal(
    chapterSource(chat).text,
    `1. Ученик: Начало\n\n2. Тьютор: ${chat.messages[1].content}\n\n3. Ученик: А биты?`,
  )
  const { text, shortened } = chapterSource(chat, 140)
  assert.ok(shortened && text.length <= 140)
  assert.match(text, /Начало.*Введениея+ \[…\] я+Вывод.*А биты\?/s)
  assert.deepEqual(chapterSource(chat, 40), { text: '', shortened: true })
})
