import type { Chat, Entry, Message } from './domain.ts'

// A task label covers only the next response. The tutor repeats it for a follow-up
// on the same exercise. Never assign a previous task to later unrelated discussion.
export function tutorMessage(answer: string, at: number): Message {
  const marker = /(?:^|\n)\s*<!--\s*forma-task:\s*([^<>\r\n]{1,160}?)\s*-->\s*$/i.exec(answer)
  const content = marker ? answer.slice(0, marker.index).trimEnd() : answer
  return {
    role: 'assistant',
    content: content || answer,
    at,
    ...(marker && content && marker[1].trim() ? { task: marker[1].trim() } : {}),
  }
}
export function timeReport(chat: Chat, entries: Entry[]) {
  const intervals = entries.filter((e) => e.chat === chat.id && e.subject === chat.subject)
  const turns: { turn: number; seconds: number; task?: string }[] = []
  const totals = new Map<string, number>()
  const groups = new Map<number, string>()
  for (const item of chat.taskGroups || []) for (const turn of item.turns) groups.set(turn, item.name)
  for (let i = 1; i < chat.messages.length; i++) {
    const before = chat.messages[i - 1],
      m = chat.messages[i]
    if (
      before.role !== 'assistant' ||
      m.role !== 'user' ||
      before.at === undefined ||
      m.at === undefined ||
      m.at < before.at
    )
      continue
    const start = before.at,
      end = m.at
    const ms = intervals.reduce(
      (sum, e) =>
        e.start === undefined
          ? sum
          : sum + Math.max(0, Math.min(end, e.start + e.ms) - Math.max(start, e.start)),
      0,
    )
    if (!ms) continue
    const task = groups.get(i + 1) || before.task
    turns.push({ turn: i + 1, seconds: Math.round(ms / 1000), task })
    if (task) totals.set(task, (totals.get(task) || 0) + ms)
  }
  return {
    lessonSeconds: Math.round(intervals.reduce((sum, e) => sum + e.ms, 0) / 1000),
    turns,
    tasks: Array.from(totals, ([name, ms]) => ({ name, seconds: Math.round(ms / 1000) })),
  }
}
export const clockText = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
