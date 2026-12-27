import { uid, type State } from './domain.ts'
import { canonical } from './knowledge.ts'
export type Packet = {
  name: string
  digest: string
  subject: string
  source: string
  concepts: { term: string; definition: string; quote: string; section: string }[]
}
export type Inbox = { packets: Packet[]; issues: string[] }
export function previewPackets(db: State, inbox: Inbox) {
  const issues = [...inbox.issues],
    seen = new Set((db.journal?.cards || []).map((c) => c.subject + ':' + canonical(c.term)))
  let duplicates = 0
  const rows = inbox.packets.flatMap((p) => {
    const subjects = db.subjects.filter((s) => !s.archived && canonical(s.name) === canonical(p.subject))
    if (subjects.length !== 1) {
      issues.push(`${p.name}: уточни предмет «${p.subject}» в файле.`)
      return []
    }
    const s = subjects[0]
    return p.concepts.flatMap((c, i) => {
      const k = s.id + ':' + canonical(c.term)
      if (seen.has(k)) {
        duplicates++
        return []
      }
      seen.add(k)
      return [
        {
          ...c,
          subject: s.id,
          owner: s.name,
          source: p.source,
          file: p.name,
          key: JSON.stringify([s.id, p.name, p.digest, i]),
        },
      ]
    })
  })
  return { issues, duplicates, rows }
}
export function acceptPackets(db: State, inbox: Inbox, keys: Set<string>, date: string): State {
  const chosen = previewPackets(db, inbox).rows.filter((r) => keys.has(r.key))
  if (!keys.size || chosen.length !== keys.size) return db
  const cards = chosen.map(({ term, section, definition, subject, source, quote }) => ({
    id: uid(),
    term,
    section,
    definition,
    subject,
    date,
    origin: { source, quote },
  }))
  return { ...db, journal: { ...db.journal, cards: [...cards, ...(db.journal?.cards || [])] } }
}
