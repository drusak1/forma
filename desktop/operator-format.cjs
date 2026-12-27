// Keep the planner and the verifier separate. Clients that reject structured outputs
// already fall back to a plain request in inference(). Local validators still apply.
const string = { type: 'string' },
  integer = { type: 'integer' },
  boolean = { type: 'boolean' }
const array = (items) => ({ type: 'array', items }),
  object = (properties) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  })
const variant = (field, name, args = {}) => object({ [field]: { type: 'string', enum: [name] }, ...args })
const tool = (name, args) => variant('tool', name, args),
  op = (name, args) => variant('op', name, args)
const course = integer,
  lesson = integer,
  file = integer,
  due = string,
  lessons = array(integer)
const tools = [
  tool('course', { course }),
  tool('calendar'),
  tool('library'),
  tool('recall', { q: string }),
  tool('search', { within: string, q: string, content: boolean, offset: integer }),
  tool('read', { file, q: string, offset: integer }),
]
const actions = [
  op('remember', { topic: string, text: string }),
  op('pin', { topic: string, file }),
  op('habit', { title: string, month: string, cue: string, minimum: string, minutes: integer }),
  op('journal', {
    day: string,
    field: {
      type: 'string',
      enum: ['text', 'focus', 'gratitude', 'tomorrow', 'sleep', 'habit', 'mood', 'vitality'],
    },
    text: string,
  }),
  op('idea', { title: string }),
  op('wish', { title: string, category: string, price: string, url: string, note: string }),
  op('planNote', { period: string, text: string }),
  op('objective', {
    period: string,
    title: string,
    target: { type: 'number' },
    unit: string,
    kind: { type: 'string', enum: ['count', 'level', 'result'] },
  }),
  op('route', { course, lessons }),
  op('homework', { course, lesson: { type: ['integer', 'null'] }, text: string, due }),
  op('schedule', {
    course,
    days: integer,
    weeks: integer,
    minutes: integer,
    next: boolean,
    weekdays: array(integer),
  }),
  op('practice', { course, lessons, due }),
  op('file', { course, file, lesson, role: { type: 'string', enum: ['practice', 'theory'] }, due }),
  op('import', { kind: { type: 'string', enum: ['book', 'article', 'both'] } }),
]
function format(name, properties) {
  return { type: 'json_schema', name, strict: true, schema: object(properties) }
}
module.exports = {
  planner: format('forma_operator', {
    plan: array(string),
    tools: array({ anyOf: tools }),
    actions: array({ anyOf: actions }),
    answer: string,
  }),
  review: format('forma_review', { ok: boolean, issue: string }),
}
