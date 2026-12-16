export type Tokens = { input: number; output: number; cached?: number }
export type Usage = { model: string; effort?: string; ms: number; tokens?: Tokens }
export type Totals = Usage & { count: number; measured: number }
// Session-only, no prompts, response content, account or lesson identifiers.
let records: Totals[] = []
const listeners = new Set<() => void>()
export const currentUsage = () => records
export function subscribeUsage(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function clearUsage() {
  records = []
  listeners.forEach((f) => f())
}
export function trackUsage(item: Usage) {
  const prev = records.find((x) => x.model === item.model && x.effort === item.effort)
  const a = prev?.tokens,
    b = item.tokens
  const tokens =
    !a || !b
      ? a || b
      : {
          input: a.input + b.input,
          output: a.output + b.output,
          cached: a.cached === undefined || b.cached === undefined ? undefined : a.cached + b.cached,
        }
  const entry: Totals = {
    model: item.model,
    effort: item.effort,
    ms: (prev?.ms || 0) + item.ms,
    count: (prev?.count || 0) + 1,
    measured: (prev?.measured || 0) + Number(!!b),
    tokens,
  }
  records = [entry, ...records.filter((r) => r !== prev)]
  listeners.forEach((f) => f())
}
export function estimate(tokens: Tokens, rates: string[]) {
  const [input, output, cached] = rates.map((v) => (v.trim() === '' ? NaN : Number(v)))
  if (![input, output].every((x) => Number.isFinite(x) && x >= 0)) return
  if (tokens.cached && !(cached >= 0 && Number.isFinite(cached))) return
  const amount =
    ((tokens.input - (tokens.cached || 0)) * input +
      tokens.output * output +
      (tokens.cached ? tokens.cached * cached : 0)) /
    1e6
  return Number.isFinite(amount) ? amount : undefined
}
