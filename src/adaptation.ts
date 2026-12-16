import { local, shift, type Chat, type State, type Subject } from './domain.ts'
import { evidenceRows, learningContext, type Attempt } from './learning.ts'
import { stepForChat } from './plan.ts'
import { topicHistory } from './topic.ts'
import { request, type Mode } from './tutor.ts'

// A projection of existing evidence, never a third memory or a claim of mastery.
export function lessonMemory(db: State, s: Subject, c: Chat) {
  if (c.fresh || c.subject !== s.id) return { chats: [], attempts: [], practice: [] }
  const step = stepForChat(s, c)
  const topic = step && topicHistory(db, s, step)
  // Without a resolvable topic, never use unrelated exercises as evidence of level.
  const chats =
    topic?.chats ??
    db.chats.filter(
      (x) =>
        !x.archived &&
        !x.interview &&
        x.subject === s.id &&
        (x.id === c.id ||
          (c.reviewId
            ? db.due.some((d) => d.id === c.reviewId && d.subject === s.id && d.chat === x.id)
            : !c.stepId && !x.stepId && x.title === c.title)),
    )
  const scope = { ...db, chats }
  const attempts = topic?.attempts ?? evidenceRows(scope, s)
  return {
    chats,
    attempts,
    practice: learningContext(scope, s, c.title + ' ' + (c.messages.at(-1)?.content || '')),
  }
}

const actions = {
  wait: ['Без подсказок', 'Не вмешивайся в решение. Если задания ещё нет, дай только условие.'],
  hint: [
    'Одна подсказка',
    'Дай один направляющий вопрос или укажи место проверки, не называй алгоритм и не давай код или ответ. Дождись попытки.',
  ],
  reframe: [
    'Другой пример',
    'Предыдущий подход не сработал. Смени представление: другой короткий пример или контрпример. Если решается задача, не решай её за ученика.',
  ],
  intuition: [
    'Сначала интуиция',
    'Объясни идею на одном простом примере. Не начинай с формальной записи или опроса.',
  ],
  depth: [
    'Углубиться',
    'Пропусти знакомое введение. Разбери обоснование, ограничения или пограничный случай.',
  ],
  practice: [
    'К практике',
    'Предложи одну задачу по теме без разбора и дождись попытки. Если решение уже прислано — сначала разбери его.',
  ],
  transfer: [
    'Новый контекст',
    'Не повторяй однотипный дрилл. При запросе практики предложи перенос на другой пример без готового решения.',
  ],
  support: [
    'Разобрать трудность',
    'Обрати внимание на затруднение из последней попытки. Не считай его постоянным. Если нужна помощь, начни с одного маленького шага.',
  ],
  example: ['Пример', 'Покажи один наглядный пример на других данных, не решение текущей задачи.'],
  visual: ['Схема', 'Покажи ход идеи схемой или таблицей, не раскрывая решение текущей задачи.'],
  direct: [
    'По запросу',
    'Отвечай на конкретный вопрос, не назначай обязательный тест. Не делай вывод о незнании при нехватке данных.',
  ],
  check: [
    'Самостоятельная попытка',
    'Не подсказывай путь или ответ до завершения попытки. Обсуди результат по факту работы в этом чате.',
  ],
} as const
export type Approach = keyof typeof actions
function choice(id: Approach, why: string) {
  const [label, instruction] = actions[id]
  return { id, label, instruction, why }
}
const strict = (mode: Mode) => mode === 'exam' || mode === 'interview'
export function approach(s: Subject, c: Chat, attempts: Attempt[], text: string, now: number) {
  const mode = c.mode || s.mode || 'auto'
  if (c.fresh || strict(mode))
    return choice('check', 'Самостоятельный режим важнее подсказок и прошлого опыта.')
  const intent = request(text.trim())
  if (intent === 'hint') {
    const previous = c.messages.filter((m) => m.role === 'user').at(-1)
    if (previous && ['hint', 'reframe'].includes(request(previous.content.trim()) || ''))
      return choice('reframe', 'Повторная просьба о помощи. Сменим объяснение.')
  }
  if (intent) return choice(intent, 'Явная просьба в текущем сообщении.')
  if (['free', 'research', 'lecture'].includes(mode))
    return choice('direct', 'Приоритет у выбранного режима.')
  if (s.style?.depth)
    return choice(s.style.depth === 1 ? 'intuition' : 'depth', 'Выбрано в настройках предмета.')
  const today = local(now),
    first = shift(today, -29)
  const recent = attempts.filter((a) => a.date >= first && a.date <= today)
  const last = recent[0]
  if (last && last.result < 3 && !last.fixed)
    return choice('support', `Последняя попытка по теме (${last.date}) потребовала помощи или не удалась.`)
  if (
    last?.result === 3 &&
    last.axes.includes(1) &&
    recent
      .slice(1)
      .some(
        (a) =>
          a.result === 3 &&
          a.axes.includes(1) &&
          a.skill.trim().toLowerCase() === last.skill.trim().toLowerCase() &&
          a.task.trim().toLowerCase() !== last.task.trim().toLowerCase(),
      )
  )
    return choice(
      'transfer',
      'Две разные задачи по одному навыку выполнены самостоятельно за последние 30 дней.',
    )
  return choice(
    'direct',
    attempts.length
      ? 'Пока нет устойчивого сигнала для смены сложности.'
      : 'Нет подтверждённых попыток по этой теме.',
  )
}
