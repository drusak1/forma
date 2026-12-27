const { z } = require('zod')
const { jsonrepair } = require('jsonrepair')
// Structured Outputs needs a closed object, with every key required. Optional material is nullable.
const string = { type: 'string' }
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const array = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems })
const nullable = (...options) => ({ anyOf: [...options, { type: 'null' }] })
const widget = nullable(
  object({ type: { type: 'string', enum: ['window', 'growth'] } }),
  object({
    type: { type: 'string', enum: ['contrast'] },
    prompt: string,
    cases: array(object({ label: string, input: string, explanation: string }), 2, 5),
  }),
)
const lessonFormat = {
  type: 'json_schema',
  name: 'forma_lesson',
  strict: true,
  schema: object({
    title: string,
    intro: string,
    sections: array(
      object({ title: string, text: string, code: nullable(string), rule: nullable(string), lab: widget }),
      2,
      6,
    ),
    steps: array(string, 3, 6),
    quiz: array(
      object({
        question: string,
        choices: array(string, 2, 5),
        correct: { type: 'integer', minimum: 0, maximum: 4 },
        why: string,
      }),
      2,
      4,
    ),
    sheet: array(object({ term: string, meaning: string }), 1, 10),
  }),
}

const line = z.string().trim().min(1).max(4000)
const lab = z.discriminatedUnion('type', [
  z.object({ type: z.literal('window') }),
  z.object({ type: z.literal('growth') }),
  z.object({
    type: z.literal('contrast'),
    prompt: line,
    cases: z
      .array(z.object({ label: line.max(200), input: line, explanation: line }))
      .min(2)
      .max(5),
  }),
])
const shape = z.object({
  // Export version belongs to the application, not the model's response schema.
  graphModes: z
    .array(z.enum(['base', 'bfs', 'dfs', 'dijkstra']))
    .min(1)
    .max(4)
    .optional(),
  editionFormat: z.enum(['chapter-1', 'complexity-1']).optional(),
  title: line.max(500),
  intro: line,
  sections: z
    .array(
      z.object({
        title: line.max(500),
        text: z.string().trim().min(1).max(12000),
        code: z.string().max(12000).optional(),
        rule: z.string().max(4000).optional(),
        lab: lab.optional(),
      }),
    )
    .min(1)
    .max(10),
  sheet: z
    .array(z.object({ term: line, meaning: line }))
    .max(12)
    .optional(),
  steps: z.array(line).min(2).max(12),
  quiz: z
    .array(
      z
        .object({
          question: line,
          choices: z.array(line).min(2).max(5),
          correct: z.int().nonnegative(),
          why: line,
        })
        .refine((q) => q.correct < q.choices.length && new Set(q.choices).size === q.choices.length),
    )
    .min(1)
    .max(8),
})
function parseLesson(text) {
  if (typeof text !== 'string' || text.length > 180000)
    throw Error('Размер ответа не подходит для HTML. Выбери меньший фрагмент.')
  const first = text.indexOf('{'),
    last = text.lastIndexOf('}')
  if (first < 0 || last <= first) throw Error('Вместо конспекта получен текст или незавершённый JSON.')
  const body = text.slice(first, last + 1),
    warnings = []
  let data
  try {
    data = JSON.parse(body)
  } catch {
    try {
      data = JSON.parse(jsonrepair(body))
      warnings.push('Исправлена разметка JSON. Проверь текст перед сохранением.')
    } catch {
      throw Error('В ответе повреждён JSON. Можно поправить его ниже без нового запроса.')
    }
  }
  if (!Array.isArray(data?.sections)) throw Error('В ответе нет списка разделов.')
  for (const [index, s] of data.sections.entries()) {
    if (!s || typeof s !== 'object') continue
    for (const name of ['lab', 'code', 'rule']) if (s[name] == null || s[name] === '') delete s[name]
    if (s.lab && !lab.safeParse(s.lab).success) {
      delete s.lab
      warnings.push(`Раздел ${index + 1}: неподдерживаемый эксперимент пропущен. Текст сохранён.`)
    }
  }
  if (data.sheet != null && !shape.shape.sheet.safeParse(data.sheet).success) {
    warnings.push('Пропущена некорректная шпаргалка.')
    delete data.sheet
  }
  if (data.sheet == null) delete data.sheet
  if (Array.isArray(data.quiz))
    for (const q of data.quiz) {
      if (typeof q?.correct === 'string' && /^\d$/.test(q.correct)) q.correct = Number(q.correct)
    }
  const result = shape.safeParse(data)
  if (!result.success) {
    const issue = result.error.issues[0]
    const field = issue.path.map((x) => (typeof x === 'number' ? x + 1 : x)).join(' → ')
    throw Error(
      `Проверь поле «${field}»${issue.code === 'too_big' ? ' (слишком длинное)' : issue.code === 'too_small' ? ' (недостаточно данных)' : issue.code === 'custom' ? ' (индекс ответа или повтор варианта)' : ''}. Можно исправить ответ ниже без повторной генерации.`,
    )
  }
  return { ...result.data, warnings }
}
module.exports = { parseLesson, lessonFormat }

// Only new exports pass through this step. Old lessons must still render byte-for-byte.
function prepareChapter(text) {
  const { warnings, ...lesson } = parseLesson(text)
  // Only the main subject selects a lab. A footnote on complexity must not redirect a graph lesson.
  const focus = lesson.title
  delete lesson.graphModes
  const complexity =
    !/^(?:bfs|dfs|(?:алгоритм )?дейкстр|(?:поиск|обход) в (?:ширину|глубину))/i.test(focus) &&
    /асимптотик|асимптотическ|big[ -]?o\b|(?:временн|алгоритмическ|пространственн)\S*\s+сложност|сложност\S* алгоритм|[oо]\s*[,/]\s*Ω\s*(?:и|,|\/)\s*Θ/iu.test(
      focus,
    )
  lesson.editionFormat = complexity ? 'complexity-1' : 'chapter-1'
  if (!complexity) {
    const modes = []
    if (/\bbfs\b|(?:обход|поиск)\S* в ширину/i.test(focus)) modes.push('bfs')
    if (/\bdfs\b|(?:обход|поиск)\S* в глубину/i.test(focus)) modes.push('dfs')
    if (/дейкстр|\bdijkstra/i.test(focus)) modes.push('dijkstra')
    if (
      !modes.length &&
      /(?:^|[^\p{L}])граф(?:а|е|ом|у|ы|ов|ам|ами|ах)?(?!\p{L})|(?:списк|матриц)\S* смежности|\bgraphs?\b/iu.test(
        focus,
      ) &&
      !/(?:^|\s)ориентированн|топологич|(?:^|\s)взвешен|union.?find|поток|остов|граф знаний|граф обучения|кратчайш|двудольн/i.test(
        focus,
      )
    )
      modes.push('base')
    if (modes.length) lesson.graphModes = modes
  }
  const labs = lesson.sections.filter((s) => s.lab).length
  if (!complexity && !lesson.graphModes && !labs)
    warnings.push('Нет встроенных экспериментов: добавлена тренировка с восстановлением пропущенных понятий.')
  const body = JSON.stringify(lesson)
  if (body.length > 180000) throw Error('Глава слишком длинная для сохранения.')
  return { lesson: { ...lesson, warnings }, body }
}
module.exports.prepareChapter = prepareChapter
