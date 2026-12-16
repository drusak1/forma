import type { Curve } from './plots.ts'
export function labFor(title: string): 'search' | 'stack' | Curve | undefined {
  if (/бинарн\S* поиск|двоичн\S* поиск|binary search|lower.bound/i.test(title)) return 'search'
  if (/факториал|рекурси|factorial|recursion/i.test(title)) return 'stack'
  if (/сигмоид|sigmoid|логистическ\S* функц/i.test(title)) return 'sigmoid'
  if (/гаусс\S* (?:крив|функц)|gaussian function/i.test(title)) return 'gaussian'
  if (/синус|sine wave/i.test(title)) return 'sine'
  if (/экспоненциальн\S* (?:спад|затухан)|exponential decay/i.test(title)) return 'decay'
}
// All indices before lo are too small; all indices at or beyond hi are >= target.
export function lowerBound(values: readonly number[], target: number) {
  let lo = 0,
    hi = values.length
  const frames = []
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    frames.push({ lo, hi, mid })
    if (values[mid] < target) lo = mid + 1
    else hi = mid
  }
  return { frames, index: lo }
}
