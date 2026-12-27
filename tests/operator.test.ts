import { test } from 'node:test'
import a from 'node:assert/strict'
import { type Job, operate } from '../src/operator.ts'
import { blank, uid } from '../src/domain.ts'
const base: Job = {
  state: {
    ...blank(),
    subjects: [{ id: uid(), plans: [], goal: '', source: '', name: 'ML', rule: '', note: '' }],
  },
  entries: [],
  today: '2026-03-16',
  q: 'Добавь ДЗ по ML: чтение',
  folder: false,
  content: false,
  history: [],
  model: 'fake',
  progress: () => {},
  cancelled: () => false,
  call: async () => {
    throw Error('unexpected')
  },
}
test('agent can repair malformed and invalid model actions without writing or accessing OS', async () => {
  let calls = 0
  const r = await operate({
    ...base,
    call: async (op) => {
      a.equal(op, 'ask')
      return {
        answer: [
          'bad',
          '{"tools":[{"tool":"shell"}]}',
          '{"actions":[{"op":"homework","course":1,"text":"чтение"}]}',
          '{"ok":true}',
        ][calls++],
      }
    },
  })
  a.equal(calls, 4)
  a(r.proposal?.auto)
  a.equal(r.proposal.update(base.state).subjects[0].homework?.length, 1)
  a.throws(() => r.proposal?.update({ ...base.state, subjects: [] }))
  a.equal(base.state.subjects[0].homework, undefined)
})
test('agent stops when cancelled, limits retries and refuses text without opt-in', async () => {
  let calls = 0
  await a.rejects(
    operate({
      ...base,
      folder: true,
      call: async (op) => {
        calls++
        a.equal(op, 'ask')
        return { answer: '{"tools":[{"tool":"search","content":true,"q":"a"}]}' }
      },
    }),
  )
  a.equal(calls, 3)
  await a.rejects(operate({ ...base, cancelled: () => true }), /Остановлено/)
})
test('review flags incomplete proposals and the second draft is the only one applied', async () => {
  let tries = 0
  const result = await operate({
    ...base,
    q: 'Добавь ДЗ по ML: чтение и тест',
    call: async (_t, data: any) => {
      const s = JSON.parse(data.messages[1].content)
      if (s.review)
        return { answer: JSON.stringify({ ok: s.proposed.includes('тест'), issue: 'Не хватает теста' }) }
      tries++
      return {
        answer: JSON.stringify({
          actions: [{ op: 'homework', course: 1, text: s.results.length ? 'чтение\nтест' : 'чтение' }],
        }),
      }
    },
  })
  a.equal(tries, 2)
  const h = result.proposal?.update(base.state).subjects[0].homework
  a.equal(h?.length, 1)
  a.equal(h?.[0].items?.length, 2)
})
test('agent can locate an older clarification outside the short recent window', async () => {
  const history = [
    { q: 'Цель — статистика', a: 'Понял' },
    ...Array.from({ length: 25 }, () => ({ q: 'А ещё?', a: 'Пример' })),
  ]
  const r = await operate({
    ...base,
    history,
    q: 'Какая была цель?',
    call: async (_, raw: any) => {
      const s = JSON.parse(raw.messages[1].content)
      if (!s.results.length) return { answer: '{"tools":[{"tool":"recall","q":"цель"}]}' }
      return { answer: JSON.stringify({ answer: s.results[0].result[0].q }) }
    },
  })
  a.match(r.text, /статистика/)
  a.equal(r.proposal, undefined)
})
const natural =
  'Приведи в порядок мою математику ШАД, оставь теорвер, матан и агилу, проверь домашки и составь нормальный план.\n\nесли есть что-то доп. то дай мне знать там мы уже обсудим это'
const naturalState = {
  ...blank(),
  subjects: [
    {
      ...base.state.subjects[0],
      name: 'Математика · ШАД',
      steps: ['Комбинаторика', 'Вероятность', 'Линейная алгебра', 'Математический анализ'].map((track) => ({
        id: uid(),
        title: track,
        track,
        done: false,
      })),
    },
  ],
}
const audit = { sources: [], empty: [1, 2], unlinked: [], theory: [] }
test('chat: a combined plan + audit request can use comments and cannot silently add unrelated homework', async () => {
  let plans = 0,
    reviews = 0,
    checks = 0
  const outcome = await operate({
    ...base,
    q: natural,
    state: naturalState,
    call: async (t, data: any) => {
      if (t === 'assignment-audit') {
        checks++
        a.equal(data.verify, true)
        return { audit }
      }
      if (t === 'homework-lessons') return { lessonTasks: [] }
      const input = JSON.parse(data.messages[1].content)
      if (input.review) {
        a.equal(data.operatorFormat, 'review')
        reviews++
        return { answer: reviews === 1 ? 'not json' : '{"ok":true,"issue":""}' }
      }
      a.equal(data.operatorFormat, 'planner')
      a.deepEqual(input.results[0].result.audit, audit)
      plans++
      const actions: any[] = [{ op: 'route', course: 1, lessons: [2, 4, 3] }]
      if (plans === 1) actions.push({ op: 'homework', course: 1, lesson: null, text: 'extra' })
      return {
        answer: JSON.stringify({
          actions,
          answer: 'Дополнительно можно подобрать практику.',
          plan: ['сверить', 'составить'],
          tools: [],
        }),
      }
    },
  })
  a.equal(plans, 2)
  a.equal(reviews, 2)
  a.equal(checks, 1)
  a(outcome.proposal)
  a(!outcome.proposal.auto)
  a.match(outcome.text, /Дополнительно/)
  a.match(outcome.text, /По данным Forma/)
  a.equal(outcome.proposal.update(naturalState).subjects[0].homework, undefined)
})
test('chat: protocol instructions remain private on invalid planner and reviewer replies', async () => {
  for (const review of [false, true]) {
    const status: string[] = []
    const out = await operate({
      ...base,
      progress: (s) => status.push(s),
      call: async (_, data: any) => ({
        answer:
          review && data.operatorFormat === 'planner'
            ? '{"actions":[{"op":"homework","course":1,"text":"чтение"}]}'
            : '{"unknown":"broken"}',
      }),
    })
    a.equal(out.proposal, undefined)
    a.doesNotMatch([out.text, ...status].join(' '), /JSON|схеме|unknown|формат/i)
    a.match(out.text, /Ничего не изменил/)
  }
})

test('paired Obsidian: named folder constrains search, annual planning stays conversational', async () => {
  let calls = 0
  const result = await operate({
    ...base,
    folder: true,
    content: false,
    vaultRead: true,
    q: 'Прочитай конспект в папке «Atomic Habits» и составь план на год',
    call: async (task, data: any) => {
      if (task === 'operator') {
        if (data.op === 'search') {
          a.equal(data.within, 'Atomic Habits')
          return {
            found: {
              total: 1,
              skipped: 0,
              limited: false,
              files: [{ id: 'one', name: 'Книги/Atomic Habits/Конспект.md' }],
            },
          }
        }
        a.deepEqual(data, { op: 'read', id: 'one', offset: undefined, q: undefined })
        return { value: 'По одной привычке' }
      }
      a.equal(task, 'ask')
      const s = JSON.parse(data.messages[1].content)
      a(s.vaultRead && s.content)
      if (calls++ === 0)
        return { answer: JSON.stringify({ tools: [{ tool: 'search', q: 'Конспект', within: '' }] }) }
      if (calls === 2) return { answer: JSON.stringify({ tools: [{ tool: 'read', file: 1 }] }) }
      a.equal(s.results[1].result.snippet, 'По одной привычке')
      return { answer: JSON.stringify({ answer: 'План: начни с одной привычки.' }) }
    },
  })
  a.equal(result.text, 'План: начни с одной привычки.')
  a(!result.proposal)
})

test('personal actions: context only for planner, private saved journal not relayed, never auto commit', async () => {
  const journal = { days: { [base.today]: { text: 'PRIVATE_PRIOR' } } }
  const row = { op: 'journal', day: base.today, field: 'text', text: 'Зашёл в библиотеку' }
  const r = await operate({
    ...base,
    q: 'Запиши в дневник: Зашёл в библиотеку',
    vaultRead: true,
    context: { facts: ['TEST_FACT'], notes: [], unavailable: [] },
    call: async (t, d: any) => {
      if (t === 'operator') {
        a.deepEqual(d, { op: 'personal-draft', items: [row] })
        return { draft: { summary: row.text, ticket: 'life:1', fileOnly: false, where: 'Дневник', journal } }
      }
      a.equal(t, 'ask')
      const s = JSON.parse(d.messages[1].content)
      a(!JSON.stringify(s).includes('PRIVATE_PRIOR'))
      if (s.review) {
        a(!s.context)
        return { answer: '{"ok":true}' }
      }
      a.deepEqual(s.context.facts, ['TEST_FACT'])
      return { answer: JSON.stringify({ actions: [row] }) }
    },
  })
  a(r.proposal?.personal)
  a(!r.proposal.auto)
  a.deepEqual(r.proposal.update(base.state).journal, journal)
})
test('assistant can discuss a year without commands; explicit prohibition prevents staging', async () => {
  let calls = 0
  const r = await operate({
    ...base,
    q: 'Составь план на год, только в чате',
    call: async (t) => {
      a.equal(t, 'ask')
      return {
        answer:
          ++calls === 1
            ? '{"actions":[{"op":"idea","title":"проба"}]}'
            : '{"answer":"Давай обсудим приоритеты."}',
      }
    },
  })
  a(!r.proposal)
  a.equal(calls, 2)
})
