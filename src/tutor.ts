export const modes = {
  auto: 'Авто',
  teacher: 'Преподаватель',
  lecture: 'Лекция',
  practice: 'Практика',
  exam: 'Экзаменатор',
  interview: 'Интервью',
  research: 'Исследователь',
  free: 'Свободный диалог',
}
export type Mode = keyof typeof modes
const prompts: Record<Mode, string> = {
  auto: 'Определи формат по текущему запросу и цели. Разрешай менять подход в процессе.',
  teacher: 'Разбирай по одному шагу, адаптируйся к пониманию и спрашивай о трудностях.',
  lecture:
    'Дай связную лекцию с подзаголовками, выводом, интуицией и примерами. Не прерывай объяснение обязательными вопросами.',
  practice:
    'Минимум теории, по одной задаче. Если реализация уверенная, переходи к реальной задаче по ссылке, иначе начни с простого упражнения.',
  exam: 'Проверяй без подсказок, не раскрывай ответы до завершения попытки. Затем обоснуй оценку.',
  interview:
    'Проведи пробное интервью. Дай условие без названия паттерна, выслушай уточнения, попроси оценку сложности, разбор только после решения.',
  research:
    'Строго отделяй источники от выводов и примеров. Не придумывай ссылки. При нехватке оригинала предложи открыть раздел Статьи.',
  free: 'Следуй вопросу, не навязывай маршрут, упражнения и контрольные вопросы.',
}
export const modePrompt = (mode: Mode = 'auto') => prompts[mode]
export const feedback = [
  'Слишком просто — углубись',
  'Слишком сложно — начни с основ',
  'Больше интуиции',
  'Больше строгости',
  'Покажи пример',
  'Визуализируй схематично',
  'Дай одну подсказку',
  'Попробуем иначе',
  'Решаю сам',
]
export const preferences = {
  depth: ['Авто', 'Сначала интуиция, затем строго', 'Сразу к строгому обоснованию'],
  examples: ['Авто', 'Больше схем и наглядных примеров', 'Больше кода и контрпримеров'],
  pace: ['Авто', 'Маленькие шаги и проверка понимания', 'Пропускай знакомые упражнения'],
  length: ['Авто', 'Короткие ответы', 'Подробное объяснение'],
} as const
export type Style = Partial<Record<keyof typeof preferences, number>>
export const styleHints = (style: Style = {}) =>
  (Object.keys(preferences) as (keyof Style)[]).flatMap((k) => (style[k] ? [preferences[k][style[k]]] : []))

// A request to change the explanation is not proof of a completed exercise.
const requests = new Map([
  [feedback[0], 'depth'],
  [feedback[1], 'intuition'],
  [feedback[2], 'intuition'],
  [feedback[3], 'depth'],
  [feedback[4], 'example'],
  [feedback[5], 'visual'],
  ['Объясни с нуля', 'intuition'],
  ['Сразу к практике', 'practice'],
  ['Попробуем иначе', 'reframe'],
  ['Решаю сам', 'wait'],
  ['Дай задание без подсказок', 'wait'],
  ['Дай одну подсказку', 'hint'],
  ['Я застрял', 'hint'],
] as const)
const normalize = (text: string) =>
  text
    .trim()
    .replace(/[.!?… ]+$/u, '')
    .toLowerCase()
const commands = new Map([...requests].map(([k, v]) => [normalize(k), v]))
export function request(text: string) {
  const line = normalize(text.trim().split('\n').at(-1) || '')
  if (commands.has(line)) return commands.get(line)
  if (/^(?:я )?решаю сам[а]?$|^без подсказок$/.test(line)) return 'wait'
  if (
    /^(?:я )?(?:застрял[аи]?|не понимаю|не понял[аи]?|не получается)$|^(?:дай |можно )?подсказку$/.test(line)
  )
    return 'hint'
  if (/^(объясни иначе|всё ещё не понимаю|непонятно|не помогло)$/.test(line)) return 'reframe'
}
export function guidanceOnly(text: string) {
  return text.split('\n').every((line) => {
    const value = normalize(line)
    return (
      !value ||
      !!request(value) ||
      /^(да|нет|ок|хорошо|согласен|понял|спасибо|начнём|давай|что у нас на сегодня|проверь моё решение|покажи решение|дай решение)$/.test(
        value,
      )
    )
  })
}
