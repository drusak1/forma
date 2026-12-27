import type { State } from '../src/domain.ts'
import type { Attempt } from '../src/learning.ts'
import type { Rating, Concept } from '../src/journal.ts'
export const kinds: Record<'subject' | 'topic' | 'lesson' | 'skill' | 'concept', string>
export const states: Record<'unseen' | 'learning' | 'assisted' | 'independent' | 'error', string>
export type Vertex = {
  id: string
  kind: keyof typeof kinds
  subject: string
  title: string
  state: keyof typeof states
  attempts: Attempt[]
  rating?: Rating
  date?: string
  step?: string
  chat?: string
  card?: string
  definition?: string
  summary?: string
  section?: string
  origin?: Concept['origin']
  done?: boolean
}
export type Connection = { from: string; to: string; why: string }
export type Edge = Connection & { type: 'group' | 'manual' | 'plan' | 'direct' | 'suggested' }
export type StudyMap = { nodes: Map<string, Vertex>; edges: Edge[]; near: Map<string, Edge[]> }
export function knowledgeMap(db: State): StudyMap
export function status(rows: Attempt[], studied?: boolean): Vertex['state']
export function practiceDraft(map: StudyMap, n: Vertex): string
