import { useEffect, useRef, useState } from 'react'
import { read, save } from './platform.ts'
import type { Journal, LabEntry } from './dailyLabs.ts'

export function useDaily(
  key: 'dailyLabs' | 'dailyReads',
  today: string,
  draw: (day: string, journal: Journal) => LabEntry,
) {
  const [journal, setJournal] = useState<Journal>({}),
    [opened, open] = useState(''),
    [error, warn] = useState('')
  const ref = useRef<Journal>({})
  function persist(row: LabEntry) {
    try {
      save(key, row)
      ref.current = { ...ref.current, [row.day]: row }
      setJournal(ref.current)
      warn('')
      return true
    } catch {
      warn('Не удалось сохранить отметки на этом Mac.')
      return false
    }
  }
  function load(day: string) {
    try {
      const records = read<Journal>(key) ?? {}
      ref.current = records
      setJournal(records)
      warn('')
      const entry = draw(day,records)
      if (entry !== records[day]) persist(entry)
    } catch {
      warn('Не удалось прочитать журнал на этом Mac.')
    }
  }
  useEffect(() => {
    load(today)
  }, [today])
  function update(day: string, patch: Partial<Pick<LabEntry, 'note' | 'checked'>>) {
    return persist({ ...ref.current[day], ...patch })
  }
  return { journal, opened, open, error, load, update }
}
