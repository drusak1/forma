import type { State } from '../src/domain.ts'
import type { Objective } from '../src/strategy.ts'
export type WeekSpan = { from: string; to: string }
export function weeks(period: string): WeekSpan[]
export function facts(
  db: State,
  g: Objective,
  today: string,
): { actual: number | null; complete: boolean; rows: Array<WeekSpan & { actual: number | null }> }
