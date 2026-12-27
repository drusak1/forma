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
])
const normalize = (text) =>
  text
    .trim()
    .replace(/[.!?… ]+$/u, '')
    .toLowerCase()
const commands = new Map([...requests].map(([k, v]) => [normalize(k), v]))
export function request(text) {
  const line = normalize(text.trim().split('\n').at(-1) || '')
  if (commands.has(line)) return commands.get(line)
  if (/^(?:я )?решаю сам[а]?$|^без подсказок$/.test(line)) return 'wait'
  if (
    /^(?:я )?(?:застрял[аи]?|не понимаю|не понял[аи]?|не получается)$|^(?:дай |можно )?подсказку$/.test(line)
  )
    return 'hint'
  if (/^(объясни иначе|всё ещё не понимаю|непонятно|не помогло)$/.test(line)) return 'reframe'
}
export function guidanceOnly(text) {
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
