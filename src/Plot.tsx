import { useState } from 'react'
import { curves, plot, type Curve } from './plots.ts'
export function Plot({ curve }: { curve: Curve }) {
  const [a, set] = useState(1),
    [x, inspect] = useState(3)
  const { min, max, base, points, ys, code } = plot(curve, a)
  return (
    <div className="attention">
      <h3>Учебный пример · {curves[curve].python}</h3>
      <small>
        Что изменится, если увеличить a? Точки рассчитаны в Forma, это не результаты исследования. Шкала Y:{' '}
        {min.toFixed(2)} … {max.toFixed(2)}.
      </small>
      <svg className="plot" viewBox="-4 0 488 200" aria-label="Вычисленная кривая от 0 до 6">
        <path stroke="#bbc4da" d={`M0,20 V180 M0,${base} H480`} />
        <polyline fill="none" stroke="#375cec" strokeWidth={2} points={points} />
        <path stroke="#7282ac" strokeDasharray="4 4" d={`M${x * 80},20 V180`} />
        <circle
          cx={x * 80}
          cy={180 - ((ys[Math.round(x * 20)] - min) / (max - min)) * 160}
          r={4}
          fill="#198c75"
        />
      </svg>
      <div className="row">
        <label className="flex">
          a = {a}
          <input type="range" min="0.1" max="4" step="0.1" value={a} onChange={(e) => set(+e.target.value)} />
        </label>
        <label className="flex">
          x = {x} · y = {ys[Math.round(x * 20)].toFixed(4)}
          <input
            type="range"
            min="0"
            max="6"
            step="0.05"
            value={x}
            onChange={(e) => inspect(+e.target.value)}
          />
        </label>
      </div>
      <details>
        <summary>Код для NumPy и Matplotlib</summary>
        <pre>{code}</pre>
      </details>
    </div>
  )
}
