const { z } = require('zod'),
  { randomUUID } = require('node:crypto'),
  { isDeepStrictEqual: eq } = require('node:util')
const { snapshot } = require('./portable.cjs')
const day = z.iso.date(),
  period = z.string().regex(/^(?:19|20|21)\d\d(?:-Q[1-4])?$/),
  text = (n) =>
    z
      .string()
      .trim()
      .min(1)
      .max(n)
      .refine((v) => !/[\u0000-\u0008\u000b-\u001f]|<!--forma-progress/iu.test(v)),
  short = text(180)
const edits = z
  .array(
    z.discriminatedUnion('op', [
      z.strictObject({
        op: z.literal('journal'),
        day,
        field: z.enum(['text', 'focus', 'gratitude', 'tomorrow', 'sleep', 'habit', 'mood', 'vitality']),
        text: text(4000),
      }),
      z.strictObject({ op: z.literal('idea'), title: text(300) }),
      z.strictObject({
        op: z.literal('wish'),
        title: text(200),
        category: z.string().trim().max(60),
        price: z.string().trim().max(60),
        url: z.string().trim().max(2048),
        note: z.string().trim().max(2000),
      }),
      z.strictObject({ op: z.literal('planNote'), period, text: text(4000) }),
      z.strictObject({
        op: z.literal('objective'),
        period,
        title: short,
        target: z.number().positive().max(1e9),
        unit: z.string().trim().max(30),
        kind: z.enum(['count', 'result', 'level']),
      }),
    ]),
  )
  .min(1)
  .max(12)
const local = () => new Date().toLocaleDateString('sv-SE')
const label = {
  text: 'Запись',
  focus: 'Главное',
  gratitude: 'Вечерний итог',
  tomorrow: 'Шаг на завтра',
  mood: 'Настроение из 5',
  vitality: 'Энергия из 5',
  sleep: 'Сон, ч',
  habit: 'Привычка',
}
const marks = { full: 'Обычная', mini: 'Минимум', miss: 'Пропуск', skip: 'Пауза' }
const same = (v, w) => v.toLowerCase().replace(/\s+/gu, ' ') === w.toLowerCase().replace(/\s+/gu, ' ')
function proposal(db, items) {
  const today = local(),
    profile = db.get('personal'),
    j = structuredClone(profile.journal || {}),
    lines = []
  let where, day
  for (const a of edits.parse(items)) {
    if (a.op === 'journal') {
      if (a.day > today) throw Error('future')
      const days = (j.days ??= {}),
        row = (days[a.day] ??= {}),
        field = a.field
      if (field === 'mood' || field === 'vitality') {
        if (!/^[1-5]$/.test(a.text)) throw Error('rating')
        if (row[field] !== undefined) throw Error('occupied')
        row[field] = Number(a.text)
      } else if (field === 'sleep') {
        const val = Number(a.text.replace(',', '.'))
        if (!/^\d{1,2}([,.]\d{1,2})?$/.test(a.text) || val > 24) throw Error('sleep')
        if (row.sleep !== undefined) throw Error('occupied')
        row.sleep = val
      } else if (field === 'habit') {
        if (
          !Object.hasOwn(marks, a.text) ||
          !j.routines?.some((r) => {
            const delta = (Date.parse(a.day) - Date.parse(r.start)) / 86400000
            return delta >= 0 && delta < 28
          })
        )
          throw Error('inactive')
        if (row.habit) throw Error('occupied')
        row.habit = a.text
      } else {
        if (row[field]?.includes(a.text)) throw Error('duplicate')
        row[field] = [row[field], a.text].filter(Boolean).join('\n\n')
        if (row[field].length > { text: 30000, focus: 300, tomorrow: 300, gratitude: 500 }[field])
          throw Error('full')
      }
      lines.push(`Дневник · ${a.day} · ${label[field]}: ${field === 'habit' ? marks[a.text] : a.text}`)
      where = 'Дневник'
      day = a.day
      continue
    }
    const s = (j.strategy ??= {})
    day = undefined
    if (a.op === 'planNote') {
      const notes = (s.notes ??= {})
      if (notes[a.period]?.includes(a.text)) throw Error('duplicate')
      notes[a.period] = [notes[a.period], a.text].filter(Boolean).join('\n\n')
      if (notes[a.period].length > 16000) throw Error('full')
      lines.push(`Добавить в заметки · ${a.period}: ${a.text}`)
      day = a.period
      where = 'Планы'
    } else if (a.op === 'objective') {
      if (
        a.period.length !== 7 ||
        (a.kind === 'result' && (a.target !== 1 || a.unit)) ||
        (a.kind !== 'result' && !a.unit)
      )
        throw Error('goal')
      const goals = (s.goals ??= [])
      if (goals.some((g) => g.period === a.period && same(g.title, a.title))) throw Error('duplicate')
      const { op, ...goal } = a
      goals.push({ ...goal, id: randomUUID() })
      lines.push(
        `Цель · ${a.period}: ${a.title} · ${a.kind === 'result' ? 'разовый результат' : (a.kind === 'count' ? 'сумма' : 'последний замер') + ' ' + a.target + ' ' + a.unit}`,
      )
      where = 'Планы'
      day = a.period
    } else {
      const rows = a.op === 'wish' ? (s.wishlist ??= []) : (s.backlog ??= [])
      if (rows.some((r) => same(r.title, a.title))) throw Error('duplicate')
      const row = { title: a.title, id: randomUUID(), at: today }
      if (a.op === 'wish') {
        for (const k of ['price', 'category', 'note']) if (a[k]) row[k] = a[k]
        if (a.url) {
          const url = new URL(a.url)
          if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048)
            throw Error('link')
          row.url = url.href
        }
        where = 'Вишлист'
      } else where = 'Идеи'
      rows.unshift(row)
      lines.push(
        [where + ' · ' + a.title, row.category, row.price, row.note, row.url].filter(Boolean).join(' · '),
      )
    }
  }
  const summary = lines.join('\n\n')
  if (summary.length > 7400) throw Error('full')
  function commit(previous, next) {
    if (today !== local() || !eq(previous.journal, profile.journal) || !eq({ ...previous, journal: j }, next))
      throw Error('changed')
    db.transaction(() => {
      if (!eq(db.get('personal'), previous)) throw Error('changed')
      db.set('personal', next)
      snapshot(db)
      if (!eq(db.get('personal'), next)) throw Error('write')
    })
  }
  return { journal: j, summary, day, where, commit }
}
module.exports = { proposal }
