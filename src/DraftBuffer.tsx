import { useSyncExternalStore, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// The lesson rail needs to see unsaved typing, but unrelated components don't.
const previews = new Map<string, string>()
const listeners = new Set<() => void>()
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
function preview(id: string | undefined, value?: string) {
  if (!id) return
  if (value === undefined) previews.delete(id)
  else previews.set(id, value)
  for (const notify of listeners) notify()
}
export function useLessonDraft(id: string, stored: string) {
  return useSyncExternalStore(subscribe, () => previews.get(id) ?? stored)
}

type Editor = {
  value: string
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void
  onBlur: () => void
}

// Always key by the owner (chat, interview round or subject). Only this subtree
// updates on a keystroke. A timer tick in App must not reset text or delay saving.
export function DraftBuffer({
  value,
  lesson,
  save,
  children,
}: {
  value: string
  lesson?: string
  save: (value: string) => boolean
  children: (input: Editor, flush: () => boolean) => ReactNode
}) {
  const [local, setLocal] = useState<string>()
  const dirty = useRef<string | undefined>(undefined),
    persist = useRef(save),
    timeout = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    persist.current = save
  })
  function flush() {
    window.clearTimeout(timeout.current)
    const text = dirty.current
    if (text === undefined) return true
    dirty.current = undefined
    if (!persist.current(text)) {
      dirty.current = text
      return false
    }
    preview(lesson)
    setLocal(undefined)
    return true
  }
  useLayoutEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (!flush()) e.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    return () => {
      window.removeEventListener('beforeunload', leave)
      window.clearTimeout(timeout.current)
      if (dirty.current !== undefined) persist.current(dirty.current)
      preview(lesson)
    }
  }, [])
  return children(
    {
      value: local ?? value,
      onBlur: flush,
      onChange: (e) => {
        const next = e.target.value
        window.clearTimeout(timeout.current)
        dirty.current = next === value ? undefined : next
        setLocal(dirty.current)
        preview(lesson, dirty.current)
        if (dirty.current !== undefined) timeout.current = window.setTimeout(flush, 550)
      },
    },
    flush,
  )
}
