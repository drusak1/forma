import type { State } from '../src/domain.ts'
export function delta(before: State, after: State): string
export function merge(before: State, raw: string): State
