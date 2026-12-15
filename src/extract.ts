import { uid, type Step } from './domain.ts'

// A check mark in tutor prose is a claim, not permission to change the plan.
const clean = (s: string) => s.replace(/\*\*|__|`/g, '').trim()
const key = (s: string) =>
  clean(s)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!;:]+$/, '')
// Only collapse long, near-identical labels (e.g. «обосновать» vs «обоснование»).
export function sameTopic(a: string, b: string) {
  if (key(a) === key(b)) return true
  const tokens = (s: string) =>
    key(s)
      .replaceAll('ё', 'е')
      .match(/[а-яa-z0-9+]+/g) || []
  const x = tokens(a),
    y = tokens(b)
  if (x.length < 6 || x.length !== y.length) return false
  return x.every(
    (word, i) =>
      word === y[i] ||
      (/^[а-я]{6,}$/.test(word) && /^[а-я]{6,}$/.test(y[i]) && word.slice(0, 5) === y[i].slice(0, 5)),
  )
}
export function suggestions(text: string, steps: Step[]) {
  const items: { step: Step; existing?: Step; next: boolean }[] = []
  const seen = new Set<string>()
  let track = 'Основы',
    fence = '',
    skipLevel = 0
  for (const line of text.split(/\r?\n/)) {
    const marker = /^\s*(```|~~~)/.exec(line)
    if (marker) {
      if (!fence) fence = marker[1]
      else if (fence === marker[1]) fence = ''
      continue
    }
    if (fence) continue
    const heading = /^\s*(#{1,6})\s+(.+)/.exec(line)
    if (heading) {
      if (skipLevel && heading[1].length <= skipLevel) skipLevel = 0
      if (
        !skipLevel &&
        /шпаргал|памятк|чек[ -]?лист|самопроверк|вопросы (для|к) |перед каждой задачей|checklist|cheat sheet|self[- ]check/i.test(
          heading[2],
        )
      )
        skipLevel = heading[1].length
      track = clean(heading[2]).slice(0, 60) || 'Основы'
    }
    const check = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xх])\]\s+(.+)/i.exec(line)
    const next =
      /^(?:#{1,6}\s+)?(?:[-*]\s+)?(?:следующее занятие|следующая тема|следующий урок)\s*[:—–-]\s*(.+)/i.exec(
        clean(line),
      )
    if (!check && !next) continue
    const title = clean((next?.[1] || check?.[2]) ?? '')
    if (!next && (skipLevel || /[?？]/.test(title))) continue
    const k = key(title)
    if (!k || seen.has(k)) continue
    seen.add(k)
    const existing = steps.find((s) => sameTopic(s.title, title))
    items.push({
      existing,
      next: !!next,
      step: {
        id: uid(),
        track: next ? 'Следующие занятия' : track,
        title,
        done: !!check && check[1] !== ' ',
      },
    })
  }
  return items
}
