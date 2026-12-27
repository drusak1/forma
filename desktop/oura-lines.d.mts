import type { OuraReport, DiaryDay } from '../src/journal.ts'
export function ouraLines(r: OuraReport): string[]
export function ouraBrief(r: OuraReport, day?: string, days?: Record<string, DiaryDay>): string
