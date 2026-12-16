import { preferences, type Style } from './tutor.ts'
export function TutorStyle({ value, update }: { value: Style; update: (v: Style) => void }) {
  const labels = { depth: 'Глубина', examples: 'Примеры', pace: 'Темп', length: 'Объём' }
  return (
    <details>
      <summary>Как объяснять в этом предмете</summary>
      <div className="style-grid">
        {(Object.keys(preferences) as (keyof Style)[]).map((k) => (
          <label key={k}>
            {labels[k]}
            <select value={value[k] || 0} onChange={(e) => update({ ...value, [k]: +e.target.value })}>
              {preferences[k].map((x, i) => (
                <option key={x} value={i}>
                  {x}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <button className="link" onClick={() => update({})}>
        Вернуть автоматический выбор
      </button>
    </details>
  )
}
