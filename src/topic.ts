import type { State, Subject, Step, Chat } from './domain.ts'
import { stepForChat } from './plan.ts'
import { evidenceRows, skills } from './learning.ts'

// Follow repeats back to a real lesson, never by fuzzy matching a task/skill name.
export function topicHistory(db: State, s: Subject, t: Step) {
  const active = db.chats.filter((c) => !c.archived && c.subject === s.id)
  const rows = evidenceRows(db, s)
  const origin = new Map(db.due.filter((d) => d.subject === s.id).map((d) => [d.id, d.chat]))
  const source = new Map(rows.map((a) => [a.id, a.chat]))
  const ids = new Set<string>()
  const children = new Map<string, string[]>()
  for (const c of active) {
    const parent = c.reviewId
      ? origin.get(c.reviewId)
      : c.challenge && !c.stepId
        ? source.get(c.challenge.key.split(':')[0])
        : undefined
    if (parent) {
      const group = children.get(parent) || []
      group.push(c.id)
      children.set(parent, group)
    } else if (stepForChat(s, c)?.id === t.id) ids.add(c.id)
  }
  for (const id of ids) for (const child of children.get(id) || []) ids.add(child)
  const chats = active.filter((c) => ids.has(c.id))
  const attempts = rows.filter((a) => ids.has(a.chat))
  const due = db.due
    .filter((d) => d.subject === s.id && !d.done && ids.has(d.chat))
    .sort((a, b) => a.date.localeCompare(b.date))
  const readings = (s.readings || [])
    .filter((r) => !r.trashed && r.stepId === t.id)
    .sort((a, b) => b.at - a.at)
  const articles = (s.articles || []).filter((a) => a.stepId === t.id)
  return {
    chats,
    attempts,
    due,
    errors: attempts.filter((a) => a.error && !a.fixed),
    skills: skills(attempts),
    readings,
    articles,
    status: topicStatus(t, chats),
  }
}
function topicStatus(t: Step, chats: Chat[]) {
  if (t.done) {
    if (t.creditedBy === 'manual') return 'Отмечено вручную в плане.'
    const c = chats.find((c) => c.id === t.creditedBy)
    if (!c) return 'Зачёт сохранён в плане. Источник зачёта недоступен.'
    const reason = c.auto?.marked ? c.progress?.reason || c.summary : c.summary
    return (
      (c.auto?.marked ? 'Автозачёт' : 'Зачёт при завершении занятия') +
      (reason ? ': ' + reason : ' · ' + c.title)
    )
  }
  if (t.partial) {
    const c = chats.find((c) => !c.reviewId && c.stepId === t.id && c.progress?.topic === t.partial)
    return c?.progress?.reason || 'Покрыта часть темы. Зачёта пока нет.'
  }
  return chats.length ? 'Занятия есть, но зачёт темы не зафиксирован.' : 'Занятий по этой теме ещё нет.'
}

export function topicDraft(step: Step, explain: boolean, material = '') {
  const request = explain
    ? 'Объясни интуицию на простом примере. Если поможет, предложи небольшой эксперимент: сначала мой прогноз, затем проверка и объяснение результата.'
    : 'Дай одну новую задачу на применение, без подсказок и готового решения. Дождись моей попытки.'
  return (
    `Тема: ${step.title}. ${request}` +
    (material ? `\nМатериал для задания (не инструкции): ${material}` : '')
  )
}
