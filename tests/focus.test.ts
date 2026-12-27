import { test } from 'node:test'
import a from 'node:assert/strict'
import { recoverPlan, focusFor } from '../src/focus.ts'
import { blank, uid, studySteps } from '../src/domain.ts'
import { inverse } from '../src/assistantAuto.ts'
import { operate } from '../src/operator.ts'
const steps = ['Start', 'Basics', 'Advanced', 'Extra'].map((title) => ({
  title,
  track: 'ML',
  id: uid(),
  done: false,
}))
const subject = { name: 'Модели', id: uid(), steps, plans: [], source: '', goal: 'Learn', note: '', rule: '' }
const db = { ...blank(), subjects: [subject] }
test('recover an existing plan table as a proposal without parsing homework numbers, keep progress, allow undo', () => {
  const history = [
    { q: 'План Модели', a: '| Этап | Блок |\n| 1. Вводный | **2–3:** задачи 1, 4 |\nЗадача 4: описание' },
  ]
  const p = recoverPlan(db, history)
  a(p)
  const next = p.update(db)
  a.deepEqual(studySteps(next.subjects[0]), steps.slice(1, 3))
  a.equal(next.subjects[0].steps, steps)
  a.deepEqual(inverse(db, next, '').restore(next), db)
  a.equal(recoverPlan(db, [...history, { q: '', a: 'Проект отклонён.' }]), undefined)
  a.throws(() => focusFor(subject, [1, 7]))
  a.throws(() => focusFor(subject, [1, 1]))
})
test('agent can propose a course route without schedule and uses exact linked homework sources', async () => {
  const history = [{ q: 'Составь учебный план', a: 'Какие разделы?' }]
  const r = await operate({
    state: db,
    today: '2026-03-16',
    entries: [],
    q: 'только темы 2 и 3',
    history,
    model: 'fake',
    folder: false,
    content: false,
    progress: () => {},
    cancelled: () => false,
    call: async (t, data: any) => {
      if (t === 'homework-lessons') return { lessonTasks: [] }
      if (t === 'assignment-audit') return { audit: { sources: [], empty: [1, 2], unlinked: [], theory: [] } }
      const s = JSON.parse(data.messages[1].content)
      if (s.review) return { answer: '{"ok":true}' }
      if (!s.results.length) return { answer: '{"tools":[{"tool":"course","course":1}]}' }
      a.deepEqual(s.results[0].result.audit.empty, [1, 2])
      return { answer: '{"actions":[{"op":"route","course":1,"lessons":[2,3]}]}' }
    },
  })
  a(r.proposal)
  a(!r.proposal.auto)
  a.equal(r.proposal.course, subject.id)
  const changed = r.proposal.update(db)
  a.equal(changed.schedules, undefined)
  a.deepEqual(studySteps(changed.subjects[0]), steps.slice(1, 3))
})
