import { useState, useSyncExternalStore } from 'react'
import { currentUsage, clearUsage, subscribeUsage, estimate, type Totals } from './usage.ts'
function UsageItem({ row }: { row: Totals }) {
  const [rates, set] = useState(['', '', ''])
  const t = row.tokens,
    cost = t && estimate(t, rates)
  return (
    <div>
      <b>
        {row.model} · {row.effort || 'по умолчанию'}
      </b>
      <small>
        Ответов: {row.count} · в среднем {(row.ms / row.count / 1000).toFixed(1)} с
      </small>
      {t ? (
        <>
          <small>
            Токены за {row.measured} из {row.count} ответов: вход {t.input}, выход {t.output}
            {t.cached === undefined ? ' · кэш неизвестен' : ` · из кэша ${t.cached}`}
          </small>
          <details>
            <summary>Оценить по тарифу API</summary>
            <small>
              USD за миллион токенов. Это сравнение, не счёт за подписку.{' '}
              {t.cached === undefined ? 'Без скидки за кэш.' : ''}
            </small>
            <div className="row">
              {['Вход', 'Выход', 'Кэш'].map((name, i) =>
                i === 2 && !t.cached ? null : (
                  <label className="flex" key={name}>
                    {name}
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={rates[i]}
                      onChange={(e) => set(rates.map((v, j) => (j === i ? e.target.value : v)))}
                    />
                  </label>
                ),
              )}
            </div>
            {cost !== undefined && (
              <small>
                Ориентир за {row.measured} ответов: ${cost.toFixed(5)}
              </small>
            )}
          </details>
        </>
      ) : (
        <small>Провайдер не сообщил расход токенов.</small>
      )}
    </div>
  )
}
export function UsagePanel() {
  const rows = useSyncExternalStore(subscribeUsage, currentUsage)
  return (
    <details>
      <summary>Время и расход моделей</summary>
      <div className="stack">
        <small>
          Только успешные ответы с открытия окна, включая помощников. Без текста и истории запросов. Время
          включает ожидание сервиса.
        </small>
        {rows.map((r) => (
          <UsageItem key={JSON.stringify([r.model, r.effort])} row={r} />
        ))}
        {rows.length ? (
          <button className="link" onClick={clearUsage}>
            Сбросить счётчики
          </button>
        ) : (
          <small>Пока нет замеров.</small>
        )}
      </div>
    </details>
  )
}
