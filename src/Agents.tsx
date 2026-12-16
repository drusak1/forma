import { roles, resolveAgent, type Role, type Settings } from './agents.ts'
import type { Model } from './platform.ts'
export function Agents({
  models,
  model,
  sol,
  value,
  change,
  disabled,
}: {
  models: Model[]
  model: string
  sol?: Model
  value: Settings
  change: (v: Settings) => void
  disabled: boolean
}) {
  return (
    <fieldset className="source-fields" disabled={disabled}>
      <legend>Преподаватель и помощники</legend>
      <label>
        Когда анализировать практику
        <select
          value={value.mode}
          onChange={(e) => change({ ...value, mode: e.target.value as Settings['mode'] })}
        >
          <option value="task">После законченной задачи и в конце урока</option>
          <option value="lesson">Только в конце урока</option>
          <option value="off">Только вручную</option>
        </select>
      </label>
      <small>
        Наблюдатель делает дополнительный запрос к OpenAI с фрагментом переписки и итогом. Не меняет оценки,
        программу или правила. Вручную — в разделе «Практика».
      </small>
      <details>
        <summary>Модели и уровень рассуждения</summary>
        {(Object.keys(roles) as Role[]).map((role) => {
          const config = value.roles[role],
            current = resolveAgent(role, value, models, model, sol)
          function update(next: { slug?: string; effort?: string }) {
            change({ ...value, roles: { ...value.roles, [role]: next } })
          }
          return (
            <div key={role} className="agent-choice">
              <b>{roles[role]}</b>
              <small>
                {current.missing ? 'Модель недоступна, замена: ' : ''}
                {current.label}
              </small>
              <div className="row">
                {role !== 'tutor' && (
                  <select
                    aria-label={'Модель · ' + roles[role]}
                    value={current.missing ? '' : config?.slug || ''}
                    onChange={(e) => update({ slug: e.target.value })}
                  >
                    <option value="">Авто · Sol или модель чата</option>
                    {models.map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  aria-label={'Рассуждение · ' + roles[role]}
                  value={config?.effort || ''}
                  onChange={(e) => update({ ...config, effort: e.target.value })}
                >
                  <option value="">Авто</option>
                  <option value="default">По умолчанию модели</option>
                  {current.levels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>
              {role === 'tutor' && <small>Модель преподавателя выбирается в «Модель чата».</small>}
            </div>
          )
        })}
      </details>
    </fieldset>
  )
}
