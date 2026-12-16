// Bounded numerical models only. No generated code is run by the renderer.
export function descent(rate: number, start: number, steps: number) {
  if (
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 2.5 ||
    !Number.isFinite(start) ||
    Math.abs(start) > 5 ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > 20
  )
    throw RangeError('parameters')
  const points = [start]
  for (let i = 0; i < steps; i++) points.push(points[i] - rate * points[i])
  const behavior =
    start === 0 || rate === 0 || rate === 2
      ? 'Та же ошибка'
      : rate < 2
        ? 'Ближе к минимуму'
        : 'Дальше от минимума'
  return {
    points,
    behavior,
    code: `# f(x) = x**2 / 2, gradient = x
import matplotlib.pyplot as plt
x, rate = ${start}, ${rate}
xs = [x]
for _ in range(${steps}):
    x -= rate * x
    xs.append(x)
plt.plot(xs, 'o-')
plt.axhline(0, color='gray')
plt.xlabel('step'); plt.ylabel('x'); plt.show()`,
  }
}
export function windowTrace(input: string) {
  const chars = Array.from(input.normalize('NFC')).slice(0, 32)
  const seen = new Map<string, number>()
  let left = 0,
    best = 0
  const frames = chars.map((ch, right) => {
    const previous = seen.get(ch),
      before = left
    left = Math.max(left, (previous ?? -1) + 1)
    seen.set(ch, right)
    best = Math.max(best, right - left + 1)
    return { ch, right, previous, before, left, best }
  })
  return { chars, frames, best }
}
export function wordGaps(text: string) {
  const plain = text.normalize('NFC').trim().slice(0, 1200)
  const words = Array.from(plain.matchAll(/\p{L}[\p{L}\p{M}]*(?:[’'\-]\p{L}[\p{L}\p{M}]*)*/gu)).filter(
    (m) => m[0].length >= 2 && m[0].length <= 50,
  )
  return words.map((m) => ({
    before: plain.slice(0, m.index),
    word: m[0],
    after: plain.slice(m.index! + m[0].length),
  }))
}
export function spelling(word: string, answer: string) {
  const clean = (v: string) => v.trim().normalize('NFC').toLowerCase().replaceAll('’', "'")
  const base = (v: string) => clean(v).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l')
  return clean(word) === clean(answer) ? 'exact' : base(word) === base(answer) ? 'marks' : 'different'
}
export function referenceLinks(text: string) {
  const links = new Set<string>()
  for (const m of text.matchAll(
    /\b10\.\d{4,9}\/[\w.()/:;-]+|(?:arxiv\s*:\s*|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}(?:v\d+)?)(?!\d)/gi,
  )) {
    let key = m[0].replace(/[.,;:]+$/, '')
    while (key.endsWith(')') && key.split(')').length > key.split('(').length) key = key.slice(0, -1)
    if (key.length > 220) continue
    const link = m[1] ? 'https://arxiv.org/abs/' + m[1] : 'https://doi.org/' + key
    if (new URL(link).href !== link) continue
    links.add(link)
    if (links.size === 8) break
  }
  return [...links]
}
