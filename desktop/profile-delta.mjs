// State updates are immutable. Reuse unchanged array members, even when a new
// chat was prepended. No user-controlled object paths or executable operations.
const collections = new Set([
  'subjects',
  'chats',
  'entries',
  'due',
  'readerBooks',
  'looseArticles',
  'digests',
  'schedules',
])
const fields = new Set([...collections, 'rule', 'timer', 'journal', 'coachOff'])
export function delta(before, after) {
  const edits = []
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = before[name],
      value = after[name]
    if (old === value) continue
    if (!fields.has(name)) throw Error('field')
    if (value === undefined) {
      edits.push([name])
      continue
    }
    if (collections.has(name) && Array.isArray(old) && Array.isArray(value)) {
      const index = new Map(old.map((v, i) => [v, i]))
      const rows = value.map((v) => index.get(v) ?? v)
      if (rows.length === old.length && rows.every((r, i) => r === i)) continue
      edits.push([name, rows, old.length])
    } else edits.push([name, value])
  }
  return JSON.stringify(edits)
}
export function merge(before, raw) {
  const edits = JSON.parse(raw),
    next = { ...before },
    seen = new Set()
  if (!Array.isArray(edits)) throw Error('edits')
  for (const edit of edits) {
    if (!Array.isArray(edit) || !edit.length || edit.length > 3) throw Error('edit')
    const [name, value, length] = edit
    if (!fields.has(name) || seen.has(name)) throw Error('field')
    seen.add(name)
    if (edit.length === 1) delete next[name]
    else if (collections.has(name)) {
      const old = before[name]
      if (!Array.isArray(value) || (edit.length === 3 && (!Array.isArray(old) || length !== old.length)))
        throw Error('collection')
      next[name] = value.map((r) => {
        if (Number.isInteger(r) && edit.length === 3 && r >= 0 && r < length) return old[r]
        if (!r || typeof r !== 'object' || Array.isArray(r)) throw Error('row')
        return r
      })
    } else if (edit.length === 2) next[name] = value
    else throw Error('shape')
  }
  if (
    !Array.isArray(next.subjects) ||
    !Array.isArray(next.chats) ||
    !Array.isArray(next.entries) ||
    !Array.isArray(next.due) ||
    typeof next.rule !== 'string'
  )
    throw Error('profile')
  return next
}
