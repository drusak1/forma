import { useEffect, useRef, useState } from 'react'
import type { State, Chat } from './domain.ts'
import {
  mergeObservation,
  parseObservation,
  observationRequest,
  shouldObserve,
  type Observation,
} from './learning.ts'
import { action } from './platform.ts'
import type { Settings } from './agents.ts'

// Only events from this session can initiate requests. Imported/pending work needs a manual retry.
export function useObserver(
  db: State,
  model: string,
  mode: Settings['mode'],
  apply: (fn: (d: State) => State) => boolean,
) {
  const jobs = useRef(new WeakSet<Observation>()),
    [running, run] = useState(''),
    lock = useRef(false)
  function queue(d: State, id: string, raw?: string, manual = false) {
    const c = d.chats.find((x) => x.id === id)
    if (!model || !c || c.interview || (!manual && !shouldObserve(c, raw, mode))) return d
    const observation: Observation = {
      through: c.messages.length,
      final: c.outcome !== undefined,
      status: 'pending',
    }
    jobs.current.add(observation)
    return { ...d, chats: d.chats.map((x) => (x.id === id ? { ...x, observation } : x)) }
  }
  function analyze(c: Chat) {
    apply((d) => queue(d, c.id, undefined, true))
  }
  function pending(c: Chat) {
    return !!c.observation && jobs.current.has(c.observation)
  }
  useEffect(() => {
    if (lock.current || !model) return
    const c = db.chats.find(
      (c) => pending(c) && !c.archived && db.subjects.some((s) => s.id === c.subject && !s.archived),
    )
    if (!c) return
    const s = db.subjects.find((x) => x.id === c.subject),
      job = c.observation!
    if (!s) return
    lock.current = true
    run(c.id)
    async function process(chat: Chat) {
      let parsed: ReturnType<typeof parseObservation> | undefined
      try {
        const r = await action('ask', { purpose: 'observe', model, messages: observationRequest(s!, chat) })
        if (r.answer) parsed = parseObservation(r.answer, s!, chat)
      } catch {
        /* Leave the stored lesson intact, retry from Practice. */
      }
      jobs.current.delete(job)
      apply((d) => {
        const live = d.chats.find((x) => x.id === chat.id)
        if (
          live?.observation !== job ||
          live.archived ||
          d.subjects.find((x) => x.id === chat.subject)?.archived
        )
          return d
        return {
          ...d,
          chats: d.chats.map((x) =>
            x.id !== chat.id
              ? x
              : {
                  ...x,
                  ...(job.final && parsed?.concepts.length ? { concepts: parsed.concepts } : {}),
                  observation: { ...job, status: parsed ? 'ready' : 'failed' },
                },
          ),
          subjects: d.subjects.map((x) =>
            x.id === chat.subject && parsed ? mergeObservation(x, parsed) : x,
          ),
        }
      })
      lock.current = false
      run('')
    }
    void process(c)
  }, [db, model, running])
  return { queue, analyze, pending, running }
}
