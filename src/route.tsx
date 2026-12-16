import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { uid, type Step } from './domain.ts'
import { mergeSteps, proposeRoute, protectedTopic, canSwap, removeTopic, toggleCredit } from './plan.ts'
import { roadmap } from './graph.ts'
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
  generate?: (steps: Step[], focus: string, linksOnly: boolean) => Promise<Reply>
  settings: () => void
  demo: boolean
}) {
  const [steps, set] = useState(initial),
    [focus, write] = useState(''),
    [pending, busy] = useState(false),
    [status, info] = useState('')
  const [before] = useState(initial)
  const [undo, remember] = useState<Step[]>()
  const previous = new Map(roadmap(before).map((n) => [n.step.id, n]))
  const nodes = roadmap(steps)
  function swap(from: number, to: number) {
    if (!canSwap(steps, Math.min(from, to))) {
      info('Сначала измени связь между этими темами в графе. Перестановка разорвёт её.')
      return
    }
    const a = steps.slice()
    ;[a[from], a[to]] = [a[to], a[from]]
    set(a)
  }
  async function ask(linksOnly = false) {
    if (!generate || pending) return
    busy(true)
    info('')
    try {
      const result = await generate(steps, focus, linksOnly)
      if (!result.answer) {
        info(result.error || 'Не удалось получить план. Попробуй ещё раз.')
        return
      }
      const merged = proposeRoute(steps, result.answer, linksOnly)
      if (JSON.stringify(merged) === JSON.stringify(steps)) {
        info(linksOnly ? 'Новых связей или подписей нет.' : 'Все предложенные темы уже в плане.')
        return
      }
      remember(steps)
      set(merged)
      info(
        (linksOnly ? 'Связи предложены.' : `Новых тем: ${merged.length - steps.length}.`) +
          ' Это черновик. Проверь связи и сохрани маршрут.',
      )
    } catch {
      info(
        'Не удалось проверить ответ: неверный формат, повтор темы или некорректная связь. План не изменён.',
      )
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
            <button className="outline" disabled={pending} onClick={() => ask()}>
              {pending ? 'Составляю план…' : steps.length ? 'Дополнить с ИИ' : 'Составить с ИИ'}
            </button>
            <small>
              Один запрос в ChatGPT: цель, пожелания, правила, методика, материалы, темы, время и до трёх
              итогов занятий. Без запуска таймера.
            </small>
            {steps.length > 1 && steps.some((t) => !protectedTopic(t)) && (
              <>
                <button className="outline" disabled={pending} onClick={() => ask(true)}>
                  Предложить связи с ИИ
                </button>
                <small>
                  Только предмет, цель, пожелания и список тем. Ручные настройки и пройденные темы останутся
                  как есть. Стрелки не ограничивают выбор занятия.
                </small>
              </>
            )}
          </>
        ) : (
          !demo && (
            <button className="link" onClick={settings}>
              Подключить ChatGPT для составления плана
            </button>
          )
        )}
        {status && <p role="status">{status}</p>}
        {undo && (
          <button
            className="link"
            disabled={pending}
            onClick={() => {
              set(undo)
              remember(undefined)
              info('Вернул черновик до последнего запроса.')
            }}
          >
            Вернуть черновик до запроса
          </button>
        )}
        <div>
          {nodes.map(({ step, i, label, parents, reasons }) => {
            const old = previous.get(step.id)
            const changed =
              old &&
              (old.label !== label ||
                JSON.stringify(old.parents) !== JSON.stringify(parents) ||
                JSON.stringify(old.reasons) !== JSON.stringify(reasons))
            return (
              <div className="listitem" key={step.id}>
                <input
                  disabled={pending}
                  type="checkbox"
                  aria-label={step.title}
                  checked={step.done}
                  onChange={() => set(steps.map((s) => (s === step ? toggleCredit(s) : s)))}
                />
                <div className="flex">
                  <small>
                    {i + 1} · {step.track}
                    {!old ? ' · Новая тема' : changed ? ' · Связи или подпись изменены' : ''}
                  </small>
                  {step.title}
                  {changed && (
                    <small>
                      Было: {old.label} ·{' '}
                      {old.parents.map((id) => previous.get(id)?.label).join(', ') || 'без предпосылок'}
                    </small>
                  )}
                  <small className="route-label">
                    {changed ? 'Станет' : 'На графе'}: {label}
                    {!parents.length && ' · без предпосылок'}
                  </small>
                  {parents.map((id, j) => (
                    <small key={id}>
                      ← {nodes.find((n) => n.step.id === id)?.label} · {reasons[j]}
                    </small>
                  ))}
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
                    onClick={() => set(removeTopic(steps, step.id))}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
            )
          })}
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
        <button
          className="primary"
          disabled={pending}
          onClick={() => {
            if (JSON.stringify(before) !== JSON.stringify(initial))
              return info('План изменился в другом окне. Открой его заново, чтобы не потерять прогресс.')
            save(steps)
          }}
        >
          Сохранить маршрут
        </button>
      </div>
    </Modal>
  )
}
