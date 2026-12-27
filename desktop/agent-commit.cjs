const { snapshot } = require('./portable.cjs'),
  { isDeepStrictEqual: eq } = require('node:util')
// Additions and explicit same-day extensions only. The model never gets this IPC, database keys, OS commands or paths.
function commit(db, vault, home, previous, next, ticket) {
  const stable = ({ subjects, schedules, readerBooks, looseArticles, ...rest }) => rest
  const fields = ({ homework, plans, focus, ...rest }) => rest
  if (!eq(stable(previous), stable(next)) || previous.subjects.length !== next.subjects.length)
    throw Error('profile')
  for (const key of ['readerBooks', 'looseArticles']) {
    const old = previous[key] || [],
      current = next[key] || []
    if (!eq(old, current.slice(0, old.length))) throw Error('library')
    if (current.length > old.length) vault.verifyCopies(key, current.slice(old.length))
  }
  const refs = []
  for (const [i, s] of next.subjects.entries()) {
    const old = previous.subjects[i],
      byID = new Map((s.homework || []).map((h) => [h.id, h]))
    if (!eq(s.focus, old.focus) && !s.focus?.every((id) => s.steps?.some((t) => t.id === id)))
      throw Error('unknown step')
    if (!eq(fields(old), fields(s)) || old.homework?.some((h) => !eq(h, byID.get(h.id))))
      throw Error('subject')
    const ids = new Set(old.homework?.map((h) => h.id))
    for (const h of s.homework || []) if (!ids.has(h.id)) for (const f of h.files || []) refs.push([s.id, f])
  }
  for (const w of previous.schedules || []) {
    const current = next.schedules?.find((v) => v.week === w.week)
    if (
      !current ||
      !eq(w.limits, current.limits) ||
      w.slots.some(
        (t) =>
          !current.slots.some(
            (v) =>
              eq(t, v) ||
              (v.subject === t.subject &&
                v.day === t.day &&
                v.minutes > t.minutes &&
                v.minutes <= current.limits[t.day]),
          ),
      )
    )
      throw Error('calendar')
  }
  db.transaction(() => {
    if (!eq(db.get('personal'), previous)) throw Error('stale')
    if (ticket) vault.bind(ticket, next)
    home.register(next.subjects)
    for (const [id, f] of refs) {
      const r = db.get('homework-file:' + f.id)
      if (!r || r.name !== f.name || r.subject !== id || require('node:fs').realpathSync(r.file) !== r.file)
        throw Error('attachment')
      const st = require('node:fs').lstatSync(r.file)
      if (!st.isFile() || [st.dev, st.ino, st.size, st.mtimeMs, st.ctimeMs].join(':') !== r.stamp)
        throw Error('stale attachment')
    }
    db.set('personal', next)
    snapshot(db)
    if (!eq(db.get('personal'), next)) throw Error('readback')
  })
}
module.exports = { commit }
