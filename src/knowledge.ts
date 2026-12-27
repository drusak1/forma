import { uid, shift, type Chat, type State } from './domain.ts'
export type Suggestion = { turn: number; quote: string; term: string; definition: string; section: string }
export const canonical = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
export const conceptPrompt = `Для завершённого урока добавь в тот же JSON поле concepts: массив от 0 до 5 объектов {"turn":2,"quote":"дословный фрагмент объяснения тьютора","term":"понятие или выражение","definition":"суть своими словами и короткий собственный пример","section":"краткий тематический раздел"}. Только объяснённые на уроке знания, не задания, не ответы и не личные данные. Для языка: выражение, перевод, управление или грамматика и новый пример. Для остальных предметов: принцип, когда применим и пример. Для quote используй ровно 12–300 символов из одного сообщения assistant, turn — его номер. Если нет надёжного источника — [].`
export function extractConcepts(c: Chat, data: unknown): Suggestion[] {
  const out: Suggestion[] = []
  if (c.outcome === undefined || c.interview || !Array.isArray(data)) return out
  for (const a of data.slice(0, 20)) {
    const turn = a?.turn
    if (!Number.isInteger(turn) || turn <= Math.max(0, c.messages.length - 120)) continue
    const m = c.messages[turn - 1]
    if (m?.role !== 'assistant') continue
    const clean = (v: unknown, n: number) => (typeof v === 'string' && v.trim().length <= n ? v.trim() : '')
    const quote = clean(a.quote, 300),
      term = clean(a.term, 200),
      definition = clean(a.definition, 1500),
      section = clean(a.section, 80)
    if (
      !term ||
      !definition ||
      quote.length < 12 ||
      !m.content.includes(quote) ||
      /forma-progress|https?:\/\/|[\w.+-]+@[\w.-]+\./iu.test([quote, term, definition, section].join(' '))
    )
      continue
    if (!out.some((x) => canonical(x.term) === canonical(term)))
      out.push({ turn, quote, term, definition, section })
    if (out.length === 5) break
  }
  return out
}
export function pendingConcepts(db: State, c: Chat) {
  if (
    c.archived ||
    c.interview ||
    c.outcome === undefined ||
    !db.subjects.some((s) => s.id === c.subject && !s.archived)
  )
    return []
  return extractConcepts(c, c.concepts).filter(
    (x) =>
      !c.reviewedTerms?.includes(canonical(x.term)) &&
      !db.journal?.cards?.some((t) => t.subject === c.subject && canonical(t.term) === canonical(x.term)),
  )
}
export function decideConcept(
  db: State,
  chat: string,
  s: Suggestion,
  date: string,
  save?: { term: string; definition: string; section: string },
): State {
  const c = db.chats.find((x) => x.id === chat)
  if (
    !c ||
    !pendingConcepts(db, c).some(
      (t) => t.turn === s.turn && t.quote === s.quote && t.term === s.term && t.definition === s.definition,
    )
  )
    return db
  const term = save?.term.trim() || '',
    definition = save?.definition.trim() || '',
    section = save?.section.trim() || ''
  const j = db.journal || {}
  if (
    save &&
    (!term ||
      !definition ||
      term.length > 200 ||
      definition.length > 4000 ||
      section.length > 80 ||
      j.cards?.some((t) => t.subject === c.subject && canonical(t.term) === canonical(term)))
  )
    return db
  return {
    ...db,
    chats: db.chats.map((x) =>
      x === c
        ? {
            ...x,
            reviewedTerms: [...(x.reviewedTerms || []), canonical(s.term)],
            concepts: x.concepts?.filter((t) => canonical(t.term) !== canonical(s.term)),
          }
        : x,
    ),
    ...(save
      ? {
          journal: {
            ...j,
            cards: [
              { id: uid(), chat, subject: c.subject, date, term, definition, section },
              ...(j.cards || []),
            ],
          },
        }
      : {}),
  }
}
export function weekEvidence(db: State, day: string) {
  const start = shift(day, -6)
  return db.subjects
    .filter((s) => !s.archived)
    .flatMap((s) => {
      const lessons = db.chats.filter(
        (c) => c.subject === s.id && !c.archived && !c.interview && c.outcome !== undefined,
      )
      const groups = new Map<
        string,
        { name: string; attempts: number; independent: number; errors: number; latest: string; chat: string }
      >()
      for (const a of s.attempts || []) {
        if (
          a.date < start ||
          a.date > day ||
          !lessons.some((c) => c.id === a.chat && c.messages[a.turn - 1]?.role === 'user')
        )
          continue
        const k = canonical(a.skill),
          g = groups.get(k) || { name: a.skill, attempts: 0, independent: 0, errors: 0, latest: '', chat: '' }
        g.attempts++
        if (a.result === 3) g.independent++
        if (a.error.trim() && !a.fixed) {
          g.errors++
          if (!g.latest) {
            g.latest = a.error
            g.chat = a.chat
          }
        }
        groups.set(k, g)
      }
      return [...groups.values()].map((g) => ({ ...g, subject: s.id, owner: s.name }))
    })
    .sort((a, b) => b.errors - a.errors || b.attempts - a.attempts)
}
