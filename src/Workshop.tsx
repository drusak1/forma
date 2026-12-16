import { useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { Modal } from './ui.tsx'
import { descent, windowTrace, wordGaps, spelling } from './experiments.ts'
import './workshop.css'

const kinds = { descent: 'Градиентный спуск', window: 'Скользящее окно', words: 'Восстанови слово' }
type Kind = keyof typeof kinds
export function suggestedLab(text: string): Kind | undefined {
  if (/градиентн\S* спуск|gradient descent|learning rate/i.test(text)) return 'descent'
  if (/скользящ\S* окн|sliding window|longest substring without/i.test(text)) return 'window'
}
function Descent() {
  const [rate, setRate] = useState(0.5),
    [start, setStart] = useState(4),
    [steps, setSteps] = useState(8),
    [guess, predict] = useState('')
  const { points, behavior, code } = descent(rate, start, steps)
  const max = Math.max(1, ...points.map(Math.abs)),
    x = (i: number) => 34 + (i * 418) / steps,
    y = (n: number) => 96 - (n * 78) / max
  const end = points.at(-1)!
  return (
    <>
      <p>Минимизируем f(x) = x² / 2. Производная равна x, поэтому каждый шаг меняет x на x − η·x.</p>
      <div className="bench-params">
        <label>
          Шаг η = {rate}
          <input
            type="range"
            min="0"
            max="2.5"
            step="0.1"
            value={rate}
            onChange={(e) => {
              setRate(+e.target.value)
              predict('')
            }}
          />
        </label>
        <label>
          Старт x₀ = {start}
          <input
            type="range"
            min="-5"
            max="5"
            value={start}
            onChange={(e) => {
              setStart(+e.target.value)
              predict('')
            }}
          />
        </label>
        <label>
          Итераций: {steps}
          <input
            type="range"
            min="1"
            max="20"
            value={steps}
            onChange={(e) => {
              setSteps(+e.target.value)
              predict('')
            }}
          />
        </label>
      </div>
      <b>Что произойдёт за один шаг?</b>
      <div className="row">
        {['Ближе к минимуму', 'Та же ошибка', 'Дальше от минимума'].map((s) => (
          <button className="outline" key={s} aria-pressed={guess === s} onClick={() => predict(s)}>
            {s}
          </button>
        ))}
      </div>
      {guess && (
        <>
          <div className="bench-result" role="status">
            <b>{guess === behavior ? 'Верно' : `Результат: ${behavior.toLowerCase()}`}</b>
            <br />
            {start === 0
              ? 'Уже в минимуме, градиент равен нулю.'
              : `Расстояние до нуля умножается на |1 − η| = ${Math.abs(1 - rate).toFixed(1)}.${rate > 1 ? ' Знак x меняется на каждом шаге.' : ''}`}
          </div>
          <svg viewBox="0 0 480 206" role="img" aria-label="Значение x по итерациям">
            <path d="M34 10V182M34 96H464" fill="none" stroke="#9caac4" strokeDasharray="4 3" />
            <text x="12" y="18">
              x
            </text>
            <text x="13" y="100">
              0
            </text>
            <polyline
              stroke="var(--accent)"
              strokeWidth="2.5"
              fill="none"
              points={points.map((n, i) => `${x(i)},${y(n)}`).join(' ')}
            />
            {points.map((n, i) => (
              <circle key={i} cx={x(i)} cy={y(n)} r="4" fill="var(--accent)">
                <title>
                  {i}: x = {n.toPrecision(4)}
                </title>
              </circle>
            ))}
            <text x="34" y="200">
              0
            </text>
            <text x="452" y="200" textAnchor="end">
              Итерация {steps}
            </text>
          </svg>
          <small>
            x₀ = {start} → x₁ = {points[1].toPrecision(4)} → x на шаге {steps} = {end.toPrecision(4)} · f(x) ={' '}
            {((end * end) / 2).toPrecision(4)}
          </small>
          <details>
            <summary>Повторить на Python · matplotlib</summary>
            <pre>{code}</pre>
          </details>
        </>
      )}
    </>
  )
}
function WindowLab() {
  const [value, setValue] = useState('abba'),
    [i, seek] = useState(0)
  const { chars, frames } = windowTrace(value),
    f = frames[i]
  return (
    <>
      <p>
        Ищем самую длинную подстроку без повторов. Как далеко нужно сдвинуть левую границу после каждого
        символа?
      </p>
      <label>
        Строка для разбора
        <input
          value={value}
          onChange={(e) => {
            setValue(Array.from(e.target.value).slice(0, 32).join(''))
            seek(0)
          }}
        />
      </label>
      {f ? (
        <>
          <div className="bench-chars">
            {chars.map((ch, k) => (
              <span key={k} data-current={i === k} data-inside={k >= f.left && k <= i}>
                <b>{ch === ' ' ? '␣' : ch}</b>
                <small>{k}</small>
              </span>
            ))}
          </div>
          <div className="bench-result" role="status">
            <b>
              Окно [{f.left}, {i}] · длина {i - f.left + 1} · максимум {f.best}
            </b>
            <p>
              {f.previous === undefined
                ? 'Символ встречается впервые.'
                : f.previous < f.before
                  ? `Прошлый «${f.ch}» на позиции ${f.previous} уже слева от окна. Назад не идём.`
                  : `Повтор «${f.ch}» на позиции ${f.previous}. Сдвигаем левую границу с ${f.before} на ${f.left}.`}
            </p>
          </div>
          <div className="row">
            <button className="outline" disabled={!i} onClick={() => seek(i - 1)}>
              Назад
            </button>
            <small className="flex">
              Шаг {i + 1} из {chars.length}
            </small>
            <button className="primary" onClick={() => seek(i + 1 === chars.length ? 0 : i + 1)}>
              {i + 1 === chars.length ? 'Сначала' : 'Следующий шаг'}
            </button>
          </div>
          <details>
            <summary>Почему достаточно одного прохода?</summary>
            <p>
              Для каждого символа запоминаем последнюю позицию. Левая граница — максимум из прежней границы и
              позиции повтора плюс один. Каждую позицию читаем один раз: в среднем O(n) времени и O(k) памяти
              для k разных символов.
            </p>
          </details>
        </>
      ) : (
        <small>Введи до 32 символов.</small>
      )}
    </>
  )
}
function Words({ text }: { text: string }) {
  const [source, edit] = useState(text.trim().slice(0, 1200) || 'Rano jadę do szkoły autobusem.'),
    [i, choose] = useState(0),
    [answer, write] = useState(''),
    [feedback, check] = useState(''),
    [hint, help] = useState(false),
    [revealed, show] = useState(false)
  const gaps = wordGaps(source),
    current = gaps[i]
  function reset(n: number) {
    choose(n)
    write('')
    check('')
    help(false)
    show(false)
  }
  return (
    <>
      {text.trim().length > 1200 && (
        <small>Взяты первые 1200 знаков. Для другого отрывка выдели фразу перед открытием.</small>
      )}
      <details>
        <summary>Изменить исходную фразу</summary>
        <textarea
          aria-label="Текст упражнения"
          value={source}
          maxLength={1200}
          onChange={(e) => {
            edit(e.target.value)
            reset(0)
          }}
        />
      </details>
      {current ? (
        <>
          <div className="bench-result bench-sentence" lang="und">
            {current.before}
            <mark>{hint ? current.word[0] + '…' : '…'}</mark>
            {current.after}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (answer.trim() && !revealed) check(spelling(current.word, answer))
            }}
          >
            <label>
              Слово {i + 1} из {gaps.length}
              <input
                aria-label="Пропущенное слово"
                autoComplete="off"
                spellCheck={false}
                value={answer}
                disabled={revealed}
                onChange={(e) => {
                  write(e.target.value)
                  check('')
                }}
              />
            </label>
            <div className="row">
              <button className="primary" disabled={!answer.trim() || revealed}>
                Проверить слово
              </button>
              <button type="button" className="link" onClick={() => help(true)}>
                Первая буква
              </button>
              <button type="button" className="link" onClick={() => show(true)}>
                Показать слово
              </button>
            </div>
          </form>
          <div role="status">
            {revealed
              ? `В оригинале: ${current.word}`
              : feedback === 'exact'
                ? 'Верно, как в оригинале.'
                : feedback === 'marks'
                  ? 'Почти! Проверь диакритику.'
                  : feedback === 'different'
                    ? 'В исходной фразе другое слово. Попробуй ещё раз.'
                    : 'Сверяем с оригиналом без учёта регистра, не оцениваем синонимы.'}
          </div>
          <div className="row">
            <button className="outline" disabled={!i} onClick={() => reset(i - 1)}>
              Назад
            </button>
            <button className="outline" onClick={() => reset((i + 1) % gaps.length)}>
              {i + 1 === gaps.length ? 'Сначала' : 'Следующее слово'}
            </button>
          </div>
        </>
      ) : (
        <p>Открой исходную фразу и введи предложение со словами длиннее одной буквы.</p>
      )}
    </>
  )
}
export function Workshop({
  topic,
  source = '',
  close,
}: {
  topic: string
  source?: string
  close: () => void
}) {
  const [kind, pick] = useState<Kind>(() => suggestedLab(topic) || suggestedLab(source) || 'words')
  return (
    <Modal title="Лаборатория" close={close}>
      <section className="workbench">
        <div className="row">
          {(Object.keys(kinds) as Kind[]).map((k) => (
            <button key={k} className="outline" aria-pressed={k === kind} onClick={() => pick(k)}>
              {kinds[k]}
            </button>
          ))}
        </div>
        <small>Локальный тренажёр · без отправки в ИИ и без оценки урока. Результаты не сохраняются.</small>
        {kind === 'descent' ? <Descent /> : kind === 'window' ? <WindowLab /> : <Words text={source} />}
      </section>
    </Modal>
  )
}
export function LabButton({
  topic,
  source,
  label = 'Лаборатория',
}: {
  topic: string
  source?: string
  label?: string
}) {
  const [selected, open] = useState<string>()
  return (
    <>
      <button
        className="link"
        onMouseDown={(e) => {
          if (e.button === 0 && e.currentTarget.closest('.assistant')) e.preventDefault()
        }}
        onClick={(e) => {
          const sel = window.getSelection(),
            block = e.currentTarget.closest('.assistant')?.querySelector('.rich')
          const chosen =
            block &&
            sel?.anchorNode &&
            sel.focusNode &&
            block.contains(sel.anchorNode) &&
            block.contains(sel.focusNode)
              ? sel.toString().trim()
              : ''
          open(chosen || block?.textContent || source || '')
        }}
      >
        <FlaskConical />
        {label}
      </button>
      {selected !== undefined && <Workshop topic={topic} source={selected} close={() => open(undefined)} />}
    </>
  )
}
