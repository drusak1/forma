import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Crosshair, Focus, Minus, Network, PencilLine, Play, Plus, RotateCcw, X } from 'lucide-react'
import { box, positions, roadmap } from './graph.ts'
import { routeStats, stepForChat } from './plan.ts'
import type { Step, Subject, Chat } from './domain.ts'
import './graph.css'

type Props = {
  subject: Subject
  chats: Chat[]
  close: () => void
  start: (step: Step, pending?: Chat) => void
  save: (steps: Step[]) => boolean
}
export function PlanGraph({ subject, chats, close, start, save }: Props) {
  const steps = subject.steps!,
    { done, total, percent, next } = routeStats(steps)
  const current = next ?? steps[steps.length - 1]
  const [selected, select] = useState(current.id),
    [edit, change] = useState<{ label: string; parents: string[] }>()
  const [scale, zoom] = useState(1)
  const canvas = useRef<HTMLDivElement>(null),
    modal = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const map = useMemo(() => positions(roadmap(steps)), [steps])
  const focus = map.items.find((n) => n.step.id === selected) ?? map.items[0]
  const related = map.items.filter(
    (n) => focus.parents.includes(n.step.id) || n.parents.includes(focus.step.id),
  )
  const step = focus.step
  const history = chats.filter((c) => stepForChat(subject, c)?.id === step.id)
  const pending = history.find((c) => c.outcome === undefined)
  const [jump, move] = useState<string | null>(current.id)
  useLayoutEffect(() => {
    const el = modal.current!
    el.showModal()
    zoom(Math.max(0.68, Math.min(1, (canvas.current!.clientWidth - 10) / map.width)))
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (!jump) return
    const n = map.items.find((x) => x.step.id === jump),
      el = canvas.current!
    if (n) {
      const neighborhood = map.items.filter(
        (m) => m === n || m.parents.includes(n.step.id) || n.parents.includes(m.step.id),
      )
      const left = Math.min(...neighborhood.map((m) => m.x)),
        right = Math.max(...neighborhood.map((m) => m.x))
      const center = (right - left + box.width + 16) * scale < el.clientWidth ? (left + right) / 2 : n.x
      el.scrollTo({ left: center * scale - el.clientWidth / 2, top: n.y * scale - el.clientHeight * 0.41 })
    }
    move(null)
  }, [jump, scale, map])
  useEffect(() => {
    const el = canvas.current!
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        zoom((z) => Math.max(0.25, Math.min(1.7, z * Math.exp(-e.deltaY * 0.01))))
        move(selected)
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [selected])
  function go(id: string) {
    select(id)
    move(id)
    change(undefined)
  }
  function resize(z: number) {
    zoom(Math.max(0.25, Math.min(1.7, z)))
    move(selected)
  }
  function fit() {
    const el = canvas.current!
    zoom(Math.min(1, (el.clientWidth - 12) / map.width, (el.clientHeight - 12) / map.height))
    move(selected)
  }
  return (
    <dialog
      className="graph-view"
      aria-label="Граф обучения"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault()
        if (edit) change(undefined)
        else close()
      }}
    >
      <header>
        <span className="graph-logo">
          <Network />
        </span>
        <div className="flex">
          <h2>{subject.name}</h2>
          <small>
            Граф обучения · Пройдено {done} из {total} · {percent}%
          </small>
        </div>
        <button
          className="outline"
          onClick={() => {
            go(current.id)
            zoom(1)
          }}
        >
          <Crosshair />
          {next ? 'К текущей теме' : 'К последней теме'}
        </button>
        <div className="graph-scale">
          <button title="Уменьшить" onClick={() => resize(scale - 0.1)}>
            <Minus />
          </button>
          <button title="Масштаб 100%" onClick={() => resize(1)}>
            {Math.round(scale * 100)}%
          </button>
          <button title="Увеличить" onClick={() => resize(scale + 0.1)}>
            <Plus />
          </button>
          <button title="Весь граф" onClick={fit}>
            <Focus />
          </button>
        </div>
        <button className="icon" aria-label="Закрыть граф" onClick={close}>
          <X />
        </button>
      </header>
      <section className="graph-body">
        <div
          className="graph-canvas"
          ref={canvas}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.target as Element).closest('button')) return
            const el = e.currentTarget
            el.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop }
          }}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerMove={(e) => {
            if (drag.current) e.currentTarget.scrollTo(drag.current.x - e.clientX, drag.current.y - e.clientY)
          }}
        >
          <div className="graph-surface" style={{ width: map.width * scale, height: map.height * scale }}>
            <div
              style={{
                width: map.width,
                height: map.height,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
            >
              <svg className="graph-links" viewBox={`0 0 ${map.width} ${map.height}`} aria-hidden="true">
                <defs>
                  {['#b8c5d9', '#4866f3', '#16a085'].map((col, i) => (
                    <marker
                      id={'arr' + i}
                      key={i}
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="5"
                      markerHeight="5"
                      orient="auto-start-reverse"
                    >
                      <path d="M0 0 L10 5 L0 10 Z" fill={col} />
                    </marker>
                  ))}
                </defs>
                {map.edges.map(({ v, w, path }) => {
                  const highlight = w === selected || v === selected,
                    passed = steps.find((s) => s.id === v)?.done,
                    ix = passed ? 2 : highlight ? 1 : 0
                  return (
                    <path
                      key={v + w}
                      d={path}
                      fill="none"
                      stroke={['#b8c5d9', '#4866f3', '#16a085'][ix]}
                      strokeWidth={highlight ? 2.8 : 1.75}
                      markerEnd={`url(#arr${ix})`}
                    />
                  )
                })}
              </svg>
              {map.items.map((n) => {
                const t = n.step
                return (
                  <button
                    key={t.id}
                    title={t.title}
                    aria-label={`${n.i + 1}. ${t.title}`}
                    aria-pressed={t.id === selected}
                    aria-current={t === next ? 'step' : undefined}
                    className={
                      'graph-topic ' +
                      (t.done ? 'cleared' : t === next ? 'current' : t.partial ? 'active' : '') +
                      (related.includes(n) ? ' near' : '')
                    }
                    style={{ ...box, left: n.x - box.width / 2, top: n.y - box.height / 2 }}
                    onClick={() => {
                      select(t.id)
                      change(undefined)
                    }}
                  >
                    <span>{t.done ? <Check /> : n.i + 1}</span>
                    <b>{n.label}</b>
                    {!t.done && !!t.partial && <i style={{ width: t.partial + '%' }} />}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
        {edit && (
          <div className="graph-editor">
            <header>
              <h3>Настроить тему № {focus.i + 1}</h3>
              <button className="icon" title="Отменить" onClick={() => change(undefined)}>
                <X />
              </button>
            </header>
            <label>
              Подпись на графе
              <input
                maxLength={60}
                value={edit.label}
                onChange={(e) => change({ ...edit, label: e.target.value })}
              />
            </label>
            <b>Какие темы ведут сюда?</b>
            <small>
              Можно выбрать несколько предыдущих тем или снять все отметки. Порядок занятий и прогресс не
              изменятся.
            </small>
            <div className="graph-choices">
              {map.items.slice(0, focus.i).map((n) => (
                <label className="row" key={n.step.id} title={n.step.title}>
                  <input
                    type="checkbox"
                    checked={edit.parents.includes(n.step.id)}
                    onChange={(e) =>
                      change({
                        ...edit,
                        parents: e.target.checked
                          ? [...edit.parents, n.step.id]
                          : edit.parents.filter((x) => x !== n.step.id),
                      })
                    }
                  />
                  {n.i + 1}. {n.label}
                </label>
              ))}
            </div>
            <button
              className="primary"
              onClick={() => {
                if (
                  save(
                    steps.map((t) =>
                      t === step
                        ? { ...step, short: edit.label.trim() || undefined, after: edit.parents }
                        : t,
                    ),
                  )
                )
                  go(step.id)
              }}
            >
              Сохранить связи
            </button>
            <button
              className="link"
              onClick={() => {
                if (
                  save(steps.map((t) => (t === step ? { ...step, short: undefined, after: undefined } : t)))
                )
                  go(step.id)
              }}
            >
              Вернуть автоподбор
            </button>
          </div>
        )}
      </section>
      <footer>
        <div className="graph-details">
          <div className="flex">
            <small>
              Тема {focus.i + 1} · {step.track} ·{' '}
              <strong>
                {step.done
                  ? 'Пройдено'
                  : step.partial
                    ? `${step.partial}% в работе`
                    : step === next
                      ? 'Следующая тема'
                      : 'В плане'}
              </strong>
            </small>
            <h3>{step.title}</h3>
          </div>
          <button
            className="outline"
            onClick={() =>
              change({ label: focus.label === step.title ? '' : focus.label, parents: focus.parents })
            }
          >
            <PencilLine />
            Связи
          </button>
          <button className="primary" onClick={() => start(step, pending)}>
            {pending ? (
              <>
                <Play />
                Продолжить
              </>
            ) : step.done ? (
              <>
                <RotateCcw />
                Повторить
              </>
            ) : (
              <>
                <Play />
                Начать занятие
              </>
            )}
          </button>
        </div>
        <div className="graph-relatives">
          <small>Связанные темы</small>
          {related.map((n) => (
            <button key={n.step.id} title={n.step.title} onClick={() => go(n.step.id)}>
              {focus.parents.includes(n.step.id) ? '←' : '→'} {n.label}
            </button>
          ))}
          {!related.length && <small>Нет связей</small>}
        </div>
      </footer>
    </dialog>
  )
}
