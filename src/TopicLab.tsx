import { useState } from 'react'
import type { Step } from './domain.ts'
import { labFor, lowerBound } from './topicLab.ts'
import { Modal, Stack } from './ui.tsx'
import { Plot } from './Plot.tsx'
const numbers = [1, 3, 3, 3, 6, 8, 11]
function SearchLab() {
  const [target, change] = useState(3),
    [i, move] = useState(0)
  const { frames, index } = lowerBound(numbers, target)
  const frame = frames[i]
  return (
    <div className="stack">
      <h3>Первая позиция ≥ x</h3>
      <label>
        Цель x = {target}
        <input
          type="range"
          min="0"
          max="12"
          value={target}
          onChange={(e) => {
            change(+e.target.value)
            move(0)
          }}
        />
      </label>
      <div className="search-strip">
        {numbers.map((n, k) => (
          <div
            key={k}
            className={
              frame
                ? k === frame.mid
                  ? 'mid'
                  : k < frame.lo || k >= frame.hi
                    ? 'excluded'
                    : ''
                : k === index
                  ? 'mid'
                  : 'excluded'
            }
          >
            <b>{n}</b>
            <small>{k}</small>
          </div>
        ))}
      </div>
      {frame ? (
        <>
          <p>
            Интервал [{frame.lo}, {frame.hi}) · середина {frame.mid}. Число {numbers[frame.mid]} меньше{' '}
            {target}? Предскажи, какую границу сдвинем.
          </p>
          <details key={i + ':' + target}>
            <summary>Почему?</summary>
            {numbers[frame.mid] < target
              ? `До середины включительно все значения меньше цели. Левая граница станет ${frame.mid + 1}.`
              : `Середина уже подходит, но левее может быть ещё одно подходящее число. Правая граница станет ${frame.mid}.`}
          </details>
        </>
      ) : (
        <p role="status">
          Позиция: {index}.{' '}
          {index === numbers.length
            ? 'Все значения меньше цели.'
            : `Первое подходящее число — ${numbers[index]}.`}{' '}
          Сравнений: {frames.length}.
        </p>
      )}
      <div className="row">
        <button className="outline" disabled={!i} onClick={() => move(i - 1)}>
          Назад
        </button>
        <button className="primary" onClick={() => move(frame ? i + 1 : 0)}>
          {frame ? 'Следующий шаг' : 'Сначала'}
        </button>
      </div>
    </div>
  )
}
export function TopicLab({ step, practice }: { step: Step; practice?: (example: string) => void }) {
  const [open, show] = useState(false)
  const lab = labFor(step.title)
  if (!lab) return null
  const name = lab === 'search' ? 'Бинарный поиск' : lab === 'stack' ? 'Стек рекурсии' : 'График функции'
  return (
    <>
      <button className="outline" onClick={() => show(true)}>
        Эксперимент · {name}
      </button>
      {open && (
        <Modal title={name} close={() => show(false)}>
          <div className="topic-lab stack">
            {lab === 'search' ? <SearchLab /> : lab === 'stack' ? <Stack /> : <Plot curve={lab} />}
            {practice && (
              <button
                className="link"
                onClick={() => practice(`Эксперимент «${name}». Предложи другой пример.`)}
              >
                К практике после эксперимента →
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
