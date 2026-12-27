import { useEffect, useState } from 'react'
import { action, type Reply } from './platform.ts'
import type { DiaryDay } from './journal.ts'

export function DiaryStatus({
  day,
  folder,
  entry,
  dirty,
}: {
  day: string
  folder: boolean
  entry?: DiaryDay
  dirty: boolean
}) {
  const [result, set] = useState<{ entry?: DiaryDay; state?: Reply['diary']; error?: string }>()
  const [generation, reload] = useState(0)
  useEffect(() => {
    if (!folder || dirty) return
    let live = true,
      timer = 0
    async function check(attempt = 0) {
      const r = await action('diary-file', { day })
      if (!live) return
      set({ entry, state: r.diary, error: r.error })
      if (r.diary?.status === 'pending' && attempt < 2)
        timer = window.setTimeout(() => check(attempt + 1), attempt ? 2500 : 5000)
    }
    const focus = () => reload((i) => i + 1)
    window.addEventListener('focus', focus)
    void check()
    return () => {
      live = false
      window.clearTimeout(timer)
      window.removeEventListener('focus', focus)
    }
  }, [day, folder, entry, dirty, generation])
  const current = result?.entry === entry ? result : undefined,
    state = current?.state
  const label = dirty
    ? 'Сохраняю…'
    : !folder
      ? entry
        ? 'Сохранено на этом Mac'
        : 'Автосохранение на этом Mac'
      : current?.error
        ? 'Не удалось проверить Obsidian'
        : !state
          ? entry
            ? 'Сохранено на Mac · проверяю Obsidian…'
            : 'Проверяю запись…'
          : {
              synced: 'Сохранено на Mac и в Obsidian',
              empty: 'Автосохранение на Mac и в Obsidian после ввода',
              pending: 'Сохранено на Mac · файл в Obsidian пока не обновлён',
              conflict: 'Сохранено на Mac · файл в Obsidian изменён вручную, не перезаписываю',
              local: 'Только на Mac · автосохранение в Obsidian выключено',
            }[state.status]
  async function open(reveal: boolean) {
    const r = await action('diary-file', { day, reveal, open: !reveal })
    set({ entry, state: r.diary, error: r.error })
  }
  return (
    <div className="jr-file">
      <div>
        <strong role="status">{label}</strong>
        {state && <small>{state.label}</small>}
      </div>
      {!dirty && state?.status === 'synced' ? (
        <div className="row">
          <button className="link" onClick={() => open(false)}>
            Открыть в Obsidian
          </button>
          <button className="link" onClick={() => open(true)}>
            В Finder
          </button>
        </div>
      ) : !dirty && folder && (current?.error || (state && state.status !== 'empty')) ? (
        <button className="link" onClick={() => reload((v) => v + 1)}>
          Проверить ещё раз
        </button>
      ) : null}
    </div>
  )
}
