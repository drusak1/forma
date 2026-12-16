import { uid, type Reading, type Subject, type Chat, type Edition } from './domain.ts'
import { stepForChat } from './plan.ts'
export function reviseReading(r: Reading, version: Edition): Reading {
  if (r.body === version.body && r.title === version.title) return r
  const { at, title, body } = r
  return { ...r, ...version, versions: [{ at, title, body }, ...(r.versions || [])].slice(0, 20) }
}
export function putReading(
  s: Subject,
  kind: Reading['kind'],
  title: string,
  body: string,
  c?: Chat,
  revision?: string,
) {
  const readings = s.readings || []
  const old = readings.find(
    (r) =>
      !r.trashed &&
      r.kind === kind &&
      (revision ? r.id === revision : kind === 'summary' && c ? r.chatId === c.id : r.body === body),
  )
  const edition = { title: title.slice(0, 1000), body, at: Date.now() }
  const item: Reading = old
    ? reviseReading(old, edition)
    : { ...edition, kind, id: uid(), stepId: c && stepForChat(s, c)?.id, chatId: c?.id }
  return { id: item.id, readings: [item, ...readings.filter((x) => x !== old)] }
}
