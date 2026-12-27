import type { State, Chat } from './domain.ts'
export function emptyChat(db: State, c: Chat) {
  return (
    !c.messages.length &&
    !c.draft.trim() &&
    c.outcome === undefined &&
    !c.reviewId &&
    !c.progress &&
    !c.archived &&
    db.timer?.chat !== c.id &&
    !db.due.some((d) => d.chat === c.id)
  )
}
export function removeRows(db: State, subject: string, ids?: string[]): State {
  const whole = !ids
  const removed = new Set(
    db.chats.filter((c) => c.subject === subject && (whole || ids.includes(c.id))).map((c) => c.id),
  )
  if (db.timer && removed.has(db.timer.chat)) return db
  const due = db.due.filter((d) => !(whole && d.subject === subject) && !removed.has(d.chat))
  const lost = new Set(db.due.filter((d) => !due.includes(d)).map((d) => d.id))
  return {
    ...db,
    ...(db.journal
      ? {
          journal: {
            ...db.journal,
            priorities:
              whole && db.journal.priorities
                ? Object.fromEntries(Object.entries(db.journal.priorities).filter(([id]) => id !== subject))
                : db.journal.priorities,
            connections: db.journal.connections?.filter(
              (link) =>
                ![link.from, link.to].some((key) => {
                  const [kind, owner, id] = key.split(':')
                  return owner === subject && (whole || (kind === 'lesson' && removed.has(id)))
                }),
            ),
            cards: db.journal.cards
              ?.filter((c) => !whole || c.subject !== subject)
              .map((c) => (c.chat && removed.has(c.chat) ? { ...c, chat: undefined } : c)),
            routines: db.journal.routines?.map((r) =>
              whole && r.subject === subject ? { ...r, subject: undefined } : r,
            ),
            ratings: db.journal.ratings
              ?.filter((x) => !whole || !x.key.startsWith(subject + ':'))
              .map((x) => (x.chat && removed.has(x.chat) ? { ...x, chat: undefined } : x)),
          },
        }
      : {}),
    ...(whole && db.schedules
      ? {
          schedules: db.schedules.map((w) => ({ ...w, slots: w.slots.filter((t) => t.subject !== subject) })),
        }
      : {}),
    subjects: db.subjects
      .filter((s) => !whole || s.id !== subject)
      .map((s) =>
        s.id !== subject
          ? s
          : {
              ...s,
              attempts: s.attempts?.filter((a) => !removed.has(a.chat)),
              proposals: s.proposals?.filter((a) => !removed.has(a.chat)),
              ignored: s.ignored?.filter((a) => !removed.has(a.split(':')[0])),
            },
      ),
    chats: db.chats
      .filter((c) => !removed.has(c.id))
      .map((c) => (c.reviewId && lost.has(c.reviewId) ? { ...c, reviewId: undefined } : c)),
    entries: db.entries
      .filter((e) => !whole || e.subject !== subject)
      .map((e) => (e.chat && removed.has(e.chat) ? { ...e, chat: undefined } : e)),
    due,
  }
}
