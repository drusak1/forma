import type { Model } from './platform.ts'
export const roles = {
  tutor: 'Преподаватель',
  observer: 'Наблюдатель',
  planner: 'Планировщик',
  notebook: 'Конспекты',
}
export type Role = keyof typeof roles
export type Settings = {
  mode: 'task' | 'lesson' | 'off'
  roles: Partial<Record<Role, { slug?: string; effort?: string }>>
}
export const defaults: Settings = { mode: 'off', roles: {} }
export function roleFor(purpose?: string): Role {
  switch (purpose) {
    case 'lesson':
      return 'notebook'
    case 'observe':
    case 'wrapup':
      return 'observer'
    case 'plan':
    case 'weekly':
      return 'planner'
    default:
      return 'tutor'
  }
}
export function resolveAgent(role: Role, settings: Settings, models: Model[], chat: string, sol?: Model) {
  const config = settings.roles[role]
  const selected = models.find((m) => m.slug === config?.slug)
  const auto = role !== 'tutor' && !selected && !!sol
  const slug = selected?.slug || (auto ? sol!.slug : chat)
  const model = models.find((m) => m.slug === slug) || (auto ? sol : undefined)
  const levels = model?.levels || []
  const effort =
    config?.effort === 'default'
      ? undefined
      : config?.effort && levels.includes(config.effort)
        ? config.effort
        : auto
          ? 'medium'
          : undefined
  return {
    slug,
    levels,
    effort,
    label: `${model?.name || slug} · ${effort || 'по умолчанию'}`,
    missing: !!config?.slug && !selected,
  }
}
