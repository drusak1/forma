import { guidanceOnly } from './guidance.mjs'

const normalized = (text) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ')
export const kinds = {
  subject: 'Предмет',
  topic: 'Тема плана',
  lesson: 'Урок',
  skill: 'Навык',
  concept: 'Понятие',
}
export const states = {
  unseen: 'Без проверки',
  learning: 'Изучается',
  assisted: 'С опорой',
  independent: 'Самостоятельно',
  error: 'Есть ошибка',
}
export function status(rows, studied = false) {
  if (rows.some((a) => a.error && !a.fixed)) return 'error'
  if (rows[0]?.result === 1 || rows[0]?.result === 2) return 'assisted'
  if (rows[0]?.result === 3 && rows.filter((a) => a.result === 3).length >= 2) return 'independent'
  return rows.length || studied ? 'learning' : 'unseen'
}
// Deliberately project only study evidence. No chat bodies, profile, diary, or proposals in the result.
export function knowledgeMap(db) {
  const nodes = new Map(),
    edges = [],
    seen = new Set(),
    near = new Map()
  const ratings = new Map()
  for (const r of db.journal?.ratings || []) if (!ratings.has(r.key)) ratings.set(r.key, r)
  function add(id, kind, title, subject, extra = {}) {
    const n = { id, kind, title, subject, attempts: [], ...extra }
    nodes.set(id, n)
    near.set(id, [])
    return n
  }
  function edge(from, to, why, type = 'direct') {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return
    const key = JSON.stringify([from, to, type])
    if (seen.has(key)) return
    seen.add(key)
    const e = { from, to, why, type }
    edges.push(e)
    near.get(from).push(e)
    near.get(to).push(e)
  }
  for (const s of db.subjects) {
    if (s.archived) continue
    const sid = s.id,
      root = 'subject:' + sid,
      ref = (k, v) => k + ':' + sid + ':' + v
    add(root, 'subject', s.name, sid)
    const topic = (id) => ref('topic', id),
      lesson = (id) => ref('lesson', id),
      skill = (label) => ref('skill', normalized(label))
    for (const t of s.steps || [])
      add(topic(t.id), 'topic', t.title, sid, { step: t.id, section: t.track, done: t.done })
    for (const t of s.steps || []) {
      for (const id of t.after || []) edge(topic(id), topic(t.id), 'Порядок в учебном плане', 'plan')
      if (!t.after)
        for (const link of t.graphHint?.links || [])
          edge(topic(link.id), topic(t.id), 'Планировщик: ' + link.why, 'suggested')
    }
    const chats = new Map()
    for (const c of db.chats) {
      if (c.subject !== sid || c.archived || c.interview || c.outcome === undefined) continue
      chats.set(c.id, c)
      add(lesson(c.id), 'lesson', c.title, sid, {
        chat: c.id,
        date: c.date,
        summary: c.summary,
        rating: ratings.get(sid + ':' + c.id),
      })
      if (c.stepId) edge(topic(c.stepId), lesson(c.id), 'Урок по теме')
    }
    for (const a of s.attempts || []) {
      const c = chats.get(a.chat),
        m = c?.messages[a.turn - 1]
      if (!c || m?.role !== 'user' || guidanceOnly(m.content) || !a.skill.trim()) continue
      const id = skill(a.skill),
        n =
          nodes.get(id) ||
          add(id, 'skill', a.skill, sid, {
            rating: ratings.get(sid + ':skill:' + a.skill.trim().toLowerCase()),
          })
      for (const target of [n, nodes.get(lesson(c.id)), nodes.get(topic(c.stepId)), nodes.get(root)])
        target?.attempts.push(a)
      edge(lesson(c.id), id, 'Практика на уроке')
    }
    for (const c of db.journal?.cards || []) {
      if (c.subject !== sid) continue
      const id = ref('concept', c.id)
      add(id, 'concept', c.term, sid, {
        card: c.id,
        section: c.section,
        definition: c.definition,
        origin: c.origin,
        date: c.date,
        rating: ratings.get(sid + ':' + c.id),
      })
      if (c.chat) edge(lesson(c.chat), id, 'Источник понятия')
      edge(id, skill(c.term), 'Совпадает название в предмете', 'suggested')
    }
    for (const n of nodes.values())
      if (n.subject === sid && n.id !== root) {
        edge(root, n.id, 'Входит в предмет', 'group')
        n.attempts.sort(
          (a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0) || b.turn - a.turn,
        )
      }
  }
  for (const link of db.journal?.connections || []) edge(link.from, link.to, link.why, 'manual')
  for (const n of nodes.values()) {
    n.state = status(
      n.attempts,
      n.kind === 'lesson' ||
        n.done ||
        !!n.rating ||
        (n.kind === 'topic' && near.get(n.id).some((e) => e.type === 'direct')),
    )
    if (n.kind === 'subject')
      n.state = n.attempts.some((a) => a.error && !a.fixed)
        ? 'error'
        : n.attempts.length
          ? 'learning'
          : 'unseen'
    if (n.kind === 'concept' && n.rating?.score === 1) n.state = 'assisted'
  }
  return { nodes, edges, near }
}

// A bounded, visible draft only. Do not send an entire graph or traverse other subjects.
export function practiceDraft(map, n) {
  const related = new Set(),
    tasks = new Set()
  for (const a of n.attempts) if (a.task) tasks.add(a.task)
  for (const e of map.near.get(n.id) || []) {
    const v = map.nodes.get(e.from === n.id ? e.to : e.from)
    if (v.subject !== n.subject) continue
    if (e.type === 'manual' && (v.kind === 'skill' || v.kind === 'concept')) related.add(v.title)
    if (e.type === 'direct' && v.kind === 'lesson' && n.kind === 'concept')
      for (const a of v.attempts) if (a.task) tasks.add(a.task)
  }
  return [
    'Тема: ' +
      n.title.slice(0, 200) +
      '. Дай новую задачу на применение, без подсказок и решения. Дождись моей попытки.',
    tasks.size ? 'Не повторяй разобранные задачи: ' + JSON.stringify([...tasks].slice(0, 4)) : null,
    related.size ? 'Связанные понятия из моего графа: ' + JSON.stringify([...related].slice(0, 3)) : null,
  ]
    .filter(Boolean)
    .join('\n')
}
