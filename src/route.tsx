import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { uid, type Step } from './domain.ts'
import { mergeSteps, parseProposal } from './plan.ts'
import type { Reply } from './platform.ts'
import { Modal } from './ui.tsx'

export function Route({
  initial,
  close,
  save,
  generate,
  settings,
  demo,
}: {
  initial: Step[]
  close: () => void
  save: (v: Step[]) => void
  generate?: (steps: Step[], focus: string) => Promise<Reply>
  settings: () => void
  demo: boolean
}) {
  const [steps, set] = useState(initial),
    [focus, write] = useState(''),
    [pending, busy] = useState(false),
    [status, info] = useState('')
  function swap(from: number, to: number) {
    const a = steps.slice()
    ;[a[from], a[to]] = [a[to], a[from]]
    set(a)
  }
  async function ask() {
    if (!generate || pending) return
    busy(true)
    info('')
    try {
      const result = await generate(steps, focus)
      if (!result.answer) {
        info(result.error || 'Не удалось получить план. Попробуй ещё раз.')
        return
      }
      const parsed = parseProposal(result.answer),
        merged = mergeSteps(steps, parsed)
      if (!parsed.length) {
        info('Не удалось распознать список тем. Попробуй повторить запрос.')
        return
      }
      if (merged.length === steps.length) {
        info('Все предложенные темы уже в плане.')
        return
      }
      set(merged)
      info(`Новых тем: ${merged.length - steps.length}. Проверь список и сохрани маршрут.`)
    } finally {
      busy(false)
    }
  }
  return (
    <Modal title="План обучения" close={close}>
      <div className="route-edit">
        {generate ? (
          <>
            <label>
              Что учесть в плане? · необязательно
              <textarea
                rows={2}
                placeholder="Например, я знаю основы. Хочу больше практики и разбор ошибок."
                maxLength={1000}
                value={focus}
                disabled={pending}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <button className="outline" disabled={pending} onClick={ask}>
              {pending ? 'Составляю план…' : steps.length ? 'Дополнить с ИИ' : 'Составить с ИИ'}
            </button>
            <small>
              Один запрос в ChatGPT: цель, пожелания, правила, методика, материалы, темы, время и до трёх
              итогов занятий. Без запуска таймера.
            </small>
          </>
        ) : (
          !demo && (
            <button className="link" onClick={settings}>
              Подключить ChatGPT для составления плана
            </button>
          )
        )}
        {status && <p role="status">{status}</p>}
        <div>
          {steps.map((step, i) => (
            <div className="listitem" key={step.id}>
              <input
                disabled={pending}
                type="checkbox"
                aria-label={step.title}
                checked={step.done}
                onChange={() => set(steps.map((s) => (s === step ? { ...s, done: !s.done } : s)))}
              />
              <div className="flex">
                <small>{step.track}</small>
                {step.title}
              </div>
              <div>
                <button
                  className="icon"
                  title="Вверх"
                  disabled={pending || !i}
                  onClick={() => swap(i, i - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  className="icon"
                  title="Вниз"
                  disabled={pending || i === steps.length - 1}
                  onClick={() => swap(i, i + 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  disabled={pending}
                  className="icon"
                  title="Убрать тему"
                  onClick={() => set(steps.filter((s) => s.id !== step.id))}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
        </div>
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            const f = ev.currentTarget,
              data = new FormData(f),
              title = String(data.get('topic')).trim()
            if (!title || pending) return
            const next = mergeSteps(steps, [
              { id: uid(), track: String(data.get('track')).trim() || 'Основы', title, done: false },
            ])
            if (next.length === steps.length) {
              info('Эта тема уже есть в разделе.')
              return
            }
            info('')
            set(next)
            ;(f.elements.namedItem('topic') as HTMLInputElement).value = ''
          }}
        >
          <label>
            Раздел
            <input disabled={pending} name="track" maxLength={60} placeholder="Основы" />
          </label>
          <div className="row">
            <input
              disabled={pending}
              className="flex"
              name="topic"
              maxLength={140}
              required
              placeholder="Добавить тему"
            />
            <button disabled={pending} className="outline">
              <Plus />
              Добавить
            </button>
          </div>
        </form>
        <button className="primary" disabled={pending} onClick={() => save(steps)}>
          Сохранить маршрут
        </button>
      </div>
    </Modal>
  )
}
