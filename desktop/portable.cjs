// A portable image is built from a whitelist, never from a copy of the live OAuth store.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { z } = require('zod')
const id = z.uuid(),
  text = z.string(),
  day = z.iso.date(),
  flag = z.boolean(),
  num = z.int().nonnegative(),
  stamp = num.max(253370764800000)
const challenge = z
  .strictObject({
    kind: z.enum(['recall', 'redo', 'mixed', 'error', 'transfer', 'retention']),
    skill: text.max(100),
    task: text.max(160),
    key: text.max(80),
  })
  .optional()
const step = z.strictObject({
  practice: challenge,
  changedAt: stamp.optional(),
  short: text.max(60).optional(),
  after: z.array(id).optional(),
  creditedBy: z.union([id, z.literal('manual')]).optional(),
  graphHint: z
    .strictObject({
      short: text.min(1).max(60),
      links: z.array(z.strictObject({ id, why: text.min(1).max(220) })).max(4),
    })
    .optional(),
  id,
  track: text,
  title: text,
  done: flag,
  partial: num.max(99).optional(),
})
const mode = z
  .enum(['auto', 'teacher', 'lecture', 'practice', 'exam', 'interview', 'research', 'free'])
  .optional()
const documentSchema = (book) =>
  z
    .strictObject({
      id,
      title: text.max(250),
      authors: text.max(500),
      url: z
        .url({ protocol: /^https$/ })
        .max(2048)
        .optional(),
      pdf: flag,
      webOnly: z.literal(true).optional(),
      openedAt: stamp.optional(),
      finished: flag.optional(),
      pdfHash: text.regex(/^[a-f0-9]{64}$/).optional(),
      stepId: id.optional(),
      sections: z
        .array(z.strictObject({ page: num.min(1).max(book ? 2500 : 400), text: text.max(3800) }))
        .min(1)
        .max(book ? 2500 : 800),
      index: num,
      read: z.array(num).max(book ? 2500 : 800),
      pins: z
        .array(
          z
            .strictObject({
              id,
              index: num,
              offset: num.max(1000000),
              quote: text.min(1).max(16000),
              box: z
                .strictObject({
                  x: z.number().min(0),
                  y: z.number().min(0),
                  w: z.number().positive(),
                  h: z.number().positive(),
                })
                .refine((r) => r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001)
                .optional(),
              kind: z.enum(['key', 'explain', 'guide', 'source', 'answer']),
              title: text.min(1).max(1500),
              body: text.min(1).max(20000),
              url: text
                .max(2048)
                .regex(/^https:\/\/doi\.org\/10\.\d{4,9}\/[^\s]+$/i)
                .optional(),
            })
            .refine((p) => (p.kind === 'source') === !!p.url),
        )
        .max(250)
        .optional(),
      history: z
        .array(
          z.strictObject({
            at: stamp,
            index: num,
            offset: num.max(3800).optional(),
            quote: text.max(3800),
            question: text.max(1500),
            answer: text.max(20000),
          }),
        )
        .max(50),
      lab: z
        .strictObject({
          size: num.min(1).max(256),
          seed: num.min(1).max(9),
          predict: text.max(100),
          revealed: flag,
        })
        .optional(),
    })
    .refine(
      (a) =>
        (!book || !!a.pdfHash) &&
        (!a.webOnly ||
          (!book && !a.pdf && !!a.url && a.sections.length === 1 && !a.history.length && !a.pins?.length)) &&
        a.index < a.sections.length &&
        (!a.pdfHash ||
          (a.pdf && a.sections.every((s, i) => s.page === i + 1 && s.text === '') && !a.history.length)) &&
        a.read.every((n) => n < a.sections.length) &&
        (!a.pins ||
          (new Set(a.pins.map((p) => p.id)).size === a.pins.length &&
            a.pins.every((p) =>
              a.pdfHash
                ? p.index < a.sections.length
                : !p.box && a.sections[p.index]?.text.startsWith(p.quote, p.offset),
            ))) &&
        a.history.every((h) => a.sections[h.index]?.text.includes(h.quote)),
    )
const article = documentSchema(false),
  readerBook = documentSchema(true)
const subject = z.strictObject({
  focus: z
    .array(id)
    .min(1)
    .max(500)
    .refine((v) => new Set(v).size === v.length)
    .optional(),
  readerBooks: z.array(readerBook).optional(),
  homework: z
    .array(
      z.strictObject({
        id,
        source: z.enum(['teacher', 'agent']),
        items: z
          .array(z.strictObject({ text: text.trim().min(1).max(6000), done: flag }))
          .min(2)
          .max(50)
          .optional(),
        text: text.trim().min(1).max(6000),
        weekly: flag.optional(),
        due: day.optional(),
        done: flag,
        created: stamp,
        chatId: id.optional(),
        lessonIds: z.array(id).min(1).optional(),
        files: z
          .array(z.strictObject({ id, name: text.min(1).max(255) }))
          .max(4)
          .optional(),
      }),
    )
    .optional(),
  style: z
    .strictObject({
      depth: num.max(2).optional(),
      examples: num.max(2).optional(),
      pace: num.max(2).optional(),
      length: num.max(2).optional(),
    })
    .optional(),
  articles: z.array(article).optional(),
  mode,
  dismissed: z.array(text.max(80)).max(200).optional(),
  change: z.strictObject({ stepId: id, key: text.max(80), skill: text.max(100), at: stamp }).optional(),
  attempts: z
    .array(
      z.strictObject({
        id,
        at: stamp.optional(),
        slot: num.max(59),
        chat: id,
        turn: num.min(1),
        date: day,
        task: text.max(160),
        skill: text.max(100),
        result: num.max(3),
        axes: z.array(num.max(2)).max(3),
        reason: text.max(360),
        error: text.max(180),
        fixed: flag.optional(),
        edited: flag.optional(),
      }),
    )
    .optional(),
  proposals: z
    .array(z.strictObject({ chat: id, turn: num.min(1), text: text.max(300) }))
    .max(10)
    .optional(),
  ignored: z.array(text.max(500)).optional(),
  id,
  archived: flag.optional(),
  noteAt: stamp.optional(),
  name: text,
  goal: text,
  rule: text,
  source: text,
  note: text,
  readings: z
    .array(
      z.strictObject({
        id,
        pinned: flag.optional(),
        trashed: flag.optional(),
        stepId: id.optional(),
        chatId: id.optional(),
        versions: z
          .array(z.strictObject({ at: stamp, title: text.max(1000), body: text.max(180000) }))
          .optional(),
        at: stamp,
        title: text.max(1000),
        kind: z.enum(['lesson', 'summary']),
        body: text.max(180000),
      }),
    )
    .optional(),
  kind: num.optional(),
  steps: z.array(step).optional(),
  file: z.strictObject({ base: text, at: stamp }).optional(),
  method: z.strictObject({ goal: text, text }).optional(),
  plans: z.array(z.strictObject({ week: day, minutes: num.max(1440), days: num.max(7) })),
})
const reportLine = text.min(1).max(900)
const interview = z.strictObject({
  scenario: text.min(1).max(50),
  guided: flag,
  adaptive: flag,
  hints: z.array(num.max(2)).max(3),
  skipped: z.array(num.max(2)).max(3),
  report: z
    .strictObject({
      summary: reportLine,
      feedback: z
        .array(
          z.strictObject({
            number: num.min(1).max(3),
            quote: text.min(1).max(240),
            strength: reportLine,
            improve: reportLine,
          }),
        )
        .min(1)
        .max(3),
      next: z.array(reportLine).min(1).max(3),
    })
    .optional(),
})
const chat = z.strictObject({
  interview: interview.optional(),
  mode,
  budget: num.max(240).optional(),
  challenge,
  concepts: z
    .array(
      z.strictObject({
        turn: num,
        quote: text.min(12).max(300),
        term: text.min(1).max(200),
        definition: text.min(1).max(1500),
        section: text.max(80),
      }),
    )
    .max(5)
    .optional(),
  reviewedTerms: z.array(text.max(1600)).optional(),
  observation: z
    .strictObject({ through: num, final: flag, status: z.enum(['pending', 'ready', 'failed']) })
    .optional(),
  id,
  subject: id,
  title: text,
  date: day,
  archived: flag.optional(),
  assessedAt: stamp.optional(),
  draft: text,
  outcome: num.max(3).optional(),
  summary: text.optional(),
  fresh: flag.optional(),
  progress: z
    .strictObject({
      plan: z
        .array(z.strictObject({ label: text.max(120), turn: num }))
        .min(2)
        .max(6),
      topic: num.max(100),
      reason: text.max(300),
      mode: z.enum(['practice', 'diagnostic']),
    })
    .optional(),
  auto: z.strictObject({ prior: num.max(99), marked: flag, repeatId: id.optional() }).optional(),
  resumed: flag.optional(),
  stepId: id.optional(),
  reviewId: id.optional(),
  messages: z.array(
    z.strictObject({
      role: z.enum(['user', 'assistant']),
      content: text,
      at: stamp.optional(),
      task: text.max(160).optional(),
    }),
  ),
  taskGroups: z
    .array(z.strictObject({ name: text.max(160), turns: z.array(num).max(200) }))
    .max(30)
    .optional(),
})
const entry = z.strictObject({
  id,
  subject: id,
  chat: id.optional(),
  date: day,
  start: stamp.optional(),
  ms: num.max(31 * 86400000),
  type: text,
  text,
})
const due = z.strictObject({
  id,
  subject: id,
  chat: id,
  title: text,
  date: day,
  moves: num,
  done: flag,
  fresh: flag,
})
const schema = z.strictObject({
  format: z.literal('forma/1'),
  at: stamp,
  model: text.max(256),
  personal: z.strictObject({
    journal: z
      .strictObject({
        strategy: z
          .strictObject({
            notes: z.record(text.regex(/^\d{4}(?:-Q[1-4])?$/), text.max(16000)).optional(),
            shareYear: z.record(text.regex(/^\d{4}$/), flag).optional(),
            areas: z.record(text.regex(/^\d{4}$/), text.max(8000)).optional(),
            goals: z
              .array(
                z.strictObject({
                  id,
                  period: text.regex(/^\d{4}-Q[1-4]$/),
                  title: text.min(1).max(180),
                  kind: z.enum(['minutes', 'days', 'lessons', 'habit', 'count', 'level', 'check', 'result']),
                  target: z.number().positive(),
                  area: text.max(80).optional(),
                  unit: text.max(30),
                  weekly: z.number().positive().optional(),
                  down: flag.optional(),
                  subject: id.optional(),
                  steps: z
                    .array(z.strictObject({ text: text.min(1).max(300), done: day.optional() }))
                    .max(100)
                    .optional(),
                  values: z.record(day, z.number().nonnegative()).optional(),
                  shared: flag.optional(),
                  from: id.optional(),
                  archived: flag.optional(),
                }),
              )
              .optional(),
            retros: z.record(text.regex(/^\d{4}-Q[1-4](?:-\d{4}-\d{2}-\d{2})?$/), text.max(4000)).optional(),
            months: z
              .array(
                z.strictObject({
                  id,
                  month: text.regex(/^\d{4}-(0[1-9]|1[0-2])$/),
                  title: text.min(1).max(300),
                  habit: flag,
                  done: flag.optional(),
                  archived: flag.optional(),
                }),
              )
              .optional(),
            wishlist: z
              .array(
                z
                  .strictObject({
                    id,
                    title: text.trim().min(1).max(200),
                    at: day,
                    category: text.max(60).optional(),
                    price: text.max(60).optional(),
                    note: text.max(2000).optional(),
                    url: z
                      .url({ protocol: /^https$/ })
                      .max(2048)
                      .refine((raw) => {
                        const u = new URL(raw)
                        return !u.username && !u.password && u.href === raw
                      })
                      .optional(),
                    favorite: flag.optional(),
                    fulfilled: day.optional(),
                    archived: flag.optional(),
                  })
                  .refine((w) => !(w.fulfilled && w.archived)),
              )
              .optional(),
            backlog: z
              .array(z.strictObject({ id, title: text.min(1).max(300), at: day, parked: flag.optional() }))
              .optional(),
            reviews: z
              .record(
                day,
                z.strictObject({
                  decision: z.enum(['keep', 'repeat', 'stop']),
                  at: day,
                  note: text.max(1000),
                  until: day.optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        days: z
          .record(
            day,
            z.strictObject({
              habit: z.enum(['full', 'mini', 'miss', 'skip']).optional(),
              focus: text.max(300).optional(),
              text: text.max(30000).optional(),
              tomorrow: text.max(300).optional(),
              oura: require('./oura.cjs').report.optional(),
              mood: num.min(1).max(5).optional(),
              vitality: num.min(1).max(5).optional(),
              energy: num.min(1).max(5).optional(),
              sleep: z.number().min(0).max(24).optional(),
              gratitude: text.max(500).optional(),
              maintenance: z.record(day, flag).optional(),
            }),
          )
          .optional(),
        routines: z
          .array(
            z.strictObject({
              start: day,
              milestone: id.optional(),
              cue: text.max(200),
              minimum: text.max(200),
              minutes: num.min(1).max(1440),
              subject: id.optional(),
            }),
          )
          .optional(),
        priorities: z
          .record(
            id,
            z.strictObject({ mode: z.enum(['focus', 'active', 'extra', 'pause']), until: day.optional() }),
          )
          .optional(),
        goals: z.record(text.regex(/^(?:\d{4}(?:-Q[1-4])?|\d{4}-\d{2}-\d{2})$/), text.max(1000)).optional(),
        connections: z
          .array(
            z.strictObject({
              from: text.min(1).max(600),
              to: text.min(1).max(600),
              why: text.trim().min(1).max(220),
            }),
          )
          .max(5000)
          .optional(),
        cards: z
          .array(
            z.strictObject({
              id,
              subject: id,
              chat: id.optional(),
              section: text.max(80).optional(),
              origin: z
                .strictObject({ source: text.min(1).max(200), quote: text.min(12).max(300) })
                .optional(),
              term: text.min(1).max(200),
              definition: text.min(1).max(4000),
              date: day,
            }),
          )
          .optional(),
        ratings: z
          .array(
            z.strictObject({
              chat: id.optional(),
              ai: flag.optional(),
              key: text.max(400),
              title: text.max(300).optional(),
              date: day,
              score: num.max(2),
              stage: num.max(4),
              next: day,
            }),
          )
          .optional(),
        labUntil: day.optional(),
        readUntil: day.optional(),
      })
      .optional(),
    schedules: z
      .array(
        z.strictObject({
          week: day,
          limits: z.array(num.max(1440)).length(7),
          slots: z.array(z.strictObject({ subject: id, day: num.max(6), minutes: num.min(1).max(1440) })),
        }),
      )
      .max(54)
      .optional(),
    coachOff: flag.optional(),
    digests: z
      .array(
        z.strictObject({ week: day, at: stamp, text: text.max(8000), ms: num, lessons: num, final: flag }),
      )
      .max(104)
      .optional(),
    version: z.literal(1),
    subjects: z.array(subject),
    looseArticles: z.array(article).optional(),
    readerBooks: z.array(readerBook).optional(),
    chats: z.array(chat),
    entries: z.array(entry),
    due: z.array(due),
    rule: text,
  }),
})
const hash = (data) => createHash('sha256').update(data).digest('hex')
const files = ['Forma.sqlite', 'Forma.json', 'Forma.md']
const max = 64 * 1024 * 1024
function validated(raw) {
  const value = schema.parse(raw),
    p = value.personal
  const subjects = new Set(p.subjects.map((s) => s.id)),
    chats = new Map(p.chats.map((c) => [c.id, c.subject]))
  for (const a of [
    p.subjects,
    p.journal?.strategy?.goals || [],
    p.journal?.strategy?.months || [],
    p.journal?.strategy?.backlog || [],
    p.journal?.strategy?.wishlist || [],
    p.chats,
    p.due,
    p.entries,
    ...p.subjects.map((s) => s.steps || []),
    ...p.subjects.map((s) => s.homework || []),
  ])
    if (new Set(a.map((x) => x.id)).size !== a.length) throw Error('duplicate')
  for (const row of [...p.chats, ...p.entries, ...p.due])
    if (!subjects.has(row.subject) || (row.chat && chats.get(row.chat) !== row.subject))
      throw Error('unknown reference')
  for (const c of p.chats) {
    const m = c.interview
    if (!m) continue
    const closed = c.outcome !== undefined,
      n = c.messages.length
    if (
      !c.fresh ||
      c.stepId ||
      c.reviewId ||
      c.challenge ||
      c.draft.length > 12000 ||
      !n ||
      n > 6 ||
      closed !== (n % 2 === 0) ||
      (!closed && m.report) ||
      (!m.guided && m.hints.length) ||
      c.messages.some((v, i) => v.role !== (i % 2 ? 'user' : 'assistant')) ||
      m.skipped.some((i) => 2 * i + 1 >= n) ||
      m.hints.some((i) => 2 * i >= n) ||
      m.report?.feedback.some(
        (f) => m.skipped.includes(f.number - 1) || !c.messages[2 * f.number - 1]?.content.includes(f.quote),
      )
    )
      throw Error('invalid interview')
  }
  for (const g of p.journal?.strategy?.goals || []) {
    const valid = (date) => date.slice(0, 4) + '-Q' + Math.ceil(+date.slice(5, 7) / 3) === g.period
    if (
      (g.kind === 'check' && g.steps?.length !== g.target) ||
      (g.kind === 'result' && g.target !== 1) ||
      Object.keys(g.values || {}).some((k) => !valid(k)) ||
      g.steps?.some((t) => t.done && !valid(t.done))
    )
      throw Error('invalid goal')
  }
  const weeks = new Set()
  for (const w of p.schedules || []) {
    if (weeks.has(w.week) || new Date(w.week + 'T00:00:00Z').getUTCDay() !== 1) throw Error('invalid week')
    weeks.add(w.week)
    const slots = new Set()
    for (const slot of w.slots) {
      const key = slot.subject + ':' + slot.day
      if (slots.has(key) || !subjects.has(slot.subject)) throw Error('invalid slot')
      slots.add(key)
    }
  }
  const sources = new Map(p.chats.map((c) => [c.id, c]))
  for (const s of p.subjects)
    for (const fact of [...(s.attempts || []), ...(s.proposals || [])]) {
      const source = sources.get(fact.chat)
      if (source?.subject !== s.id || source.messages[fact.turn - 1]?.role !== 'user')
        throw Error('missing evidence')
    }
  return value
}
function snapshot(db) {
  const personal = db.get('personal'),
    t = personal.timer
  // A live interval is materialized at its last heartbeat, without touching the actual timer.
  if (t) {
    const c = personal.chats.find((x) => x.id === t.chat)
    if (t.beat > t.start)
      personal.entries.unshift({
        id: t.id,
        chat: c.id,
        subject: c.subject,
        date: c.date,
        start: t.start,
        ms: t.beat - t.start,
        type: 'Таймер',
        text: c.title,
      })
    delete personal.timer
  }
  return validated({ format: 'forma/1', at: Date.now(), model: db.get('model') || '', personal })
}
function markdown({ personal: p, at }) {
  const lines = [
    '# Forma · Учебный профиль',
    `Обновлено: ${new Date(at).toISOString()}. Сводка для чтения. Правки в неё не импортируются.`,
    '## Правила преподавателя',
  ]
  // Keep user and tutor content inert, including Obsidian embeds and fenced code.
  const block = (v) => {
    if (v)
      lines.push(
        String(v)
          .split(/\r\n?|\n/)
          .map((x) => '    ' + x)
          .join('\n'),
      )
  }
  const label = (v) => v.replace(/[^\p{L}\p{N} .,:!?()\-]/gu, ' ')
  function addArticles(articles, book = false) {
    for (const a of articles) {
      lines.push((book ? '### Книга · ' : '### Статья · ') + label(a.title))
      block(a.authors)
      block(a.url)
      block(`Место чтения: ${a.index + 1} / ${a.sections.length}`)
      for (const pin of a.pins || []) {
        block(`Пометка · фрагмент ${pin.index + 1} · ${pin.title}`)
        block(pin.quote)
        block(pin.body)
        if (pin.url) block(pin.url)
      }
      for (const row of a.history) {
        block(row.question)
        block(row.quote)
        block(row.answer)
      }
    }
  }
  block(p.rule)
  if (p.readerBooks?.length) {
    lines.push('## Книги без предмета')
    addArticles(p.readerBooks, true)
  }
  if (p.looseArticles?.length) {
    lines.push('## Статьи без предмета')
    addArticles(p.looseArticles)
  }
  for (const item of p.digests || []) {
    lines.push('## Итоги недели · ' + item.week)
    block(item.text)
  }
  for (const s of p.subjects) {
    lines.push('## ' + label(s.name), '### Цель')
    block(s.goal)
    for (const [k, v] of [
      ['Правила', s.rule],
      ['Методика', s.method?.text],
      ['Материалы', s.source],
      ['Конспект', s.note],
    ])
      if (v) {
        lines.push('### ' + k)
        block(v)
      }
    addArticles(s.articles || [])
    addArticles(s.readerBooks || [], true)
    if (s.attempts?.length) {
      lines.push('### Практика')
      for (const a of s.attempts) {
        block(
          `${a.date} · ${a.task} · ${a.skill} · ${['Не получилось', 'С решением', 'С подсказкой', 'Самостоятельно'][a.result]} · ответ №${a.turn}`,
        )
        block(a.reason)
        if (a.error) block((a.fixed ? 'Исправлено: ' : 'Ошибка: ') + a.error)
      }
    }
    if (s.homework?.length) {
      lines.push('### Домашние задания')
      for (const h of s.homework) {
        lines.push(
          `${h.done ? 'Выполнено' : 'Не выполнено'} · ${h.source === 'teacher' ? 'Преподаватель' : 'ИИ'} · ${h.due || 'Без срока'}${h.weekly ? ' · Еженедельно' : ''}`,
        )
        if (h.items) for (const item of h.items) block((item.done ? '[x] ' : '[ ] ') + item.text)
        else block(h.text)
      }
    }
    for (const a of s.plans) lines.push(`${a.week} · ${a.minutes} мин × ${a.days} дн.`)
    if (s.focus?.length)
      lines.push(
        '### Выбранный маршрут',
        s.focus
          .map((id) => s.steps?.findIndex((t) => t.id === id) + 1)
          .filter(Boolean)
          .join(' → '),
      )
    if (s.steps?.length)
      lines.push(
        '### План',
        s.steps.map((x) => `- [${x.done ? 'x' : ' '}] ${label(x.track)} · ${label(x.title)}`).join('\n'),
      )
    for (const d of p.due.filter((x) => x.subject === s.id))
      lines.push(`Повтор ${d.date} · ${d.done ? 'готово' : 'запланирован'} · ${label(d.title)}`)
    for (const c of p.chats.filter((x) => x.subject === s.id)) {
      lines.push(`### ${c.date} · ${label(c.title)}`)
      for (const m of c.messages) {
        lines.push(m.role === 'user' ? '**Ученик**' : '**Преподаватель**')
        block(m.content)
      }
      if (c.draft) {
        lines.push('**Черновик**')
        block(c.draft)
      }
      if (c.outcome !== undefined)
        lines.push(['Не проверяли', 'Самостоятельно', 'С опорой', 'Смотрел решение'][c.outcome])
      block(c.summary)
      const report = c.interview?.report
      if (report) {
        lines.push('**Разбор интервью**')
        block(report.summary)
        for (const row of report.feedback) {
          block(row.number + '. ' + row.quote)
          block(row.strength)
          block(row.improve)
        }
        for (const next of report.next) block(next)
      }
    }
    const sessions = p.entries.filter((x) => x.subject === s.id)
    if (sessions.length)
      lines.push(
        '### Время',
        sessions
          .map((x) => `- ${x.date} · ${Math.round(x.ms / 60000)} мин · ${label(x.type)} · ${label(x.text)}`)
          .join('\n'),
      )
  }
  return lines.join('\n\n') + '\n'
}
function read(file) {
  let stat
  try {
    stat = fs.lstatSync(file)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > max) throw Error('unsafe or too large')
  return fs.readFileSync(file)
}
function fingerprint(dir) {
  if (!dir || fs.realpathSync(dir) !== dir || !fs.statSync(dir).isDirectory()) throw Error('dir')
  for (const suffix of ['-wal', '-shm', '-journal'])
    if (read(path.join(dir, files[0] + suffix))) throw Error('live db')
  const parts = files.map((name) => {
    const b = read(path.join(dir, name))
    return b ? hash(b) : null
  })
  return { parts, key: hash(JSON.stringify(parts)), empty: parts.every((x) => !x) }
}
function decode(body, sum) {
  if (typeof body !== 'string' || hash(body) !== sum) throw Error('checksum')
  return validated(JSON.parse(body))
}
function fromSqlite(file) {
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    const tables = db.prepare('SELECT name,type FROM sqlite_schema LIMIT 2').all()
    if (tables.length !== 1 || tables[0].name !== 'profile' || tables[0].type !== 'table')
      throw Error('schema')
    const rows = db.prepare('SELECT body,checksum FROM profile LIMIT 2').all()
    if (rows.length !== 1 || db.prepare('PRAGMA quick_check(1)').get().quick_check !== 'ok')
      throw Error('integrity')
    return decode(rows[0].body, rows[0].checksum)
  } finally {
    db.close()
  }
}
function load(dir, fp) {
  const choices = []
  for (const [i, name] of files.slice(0, 2).entries())
    if (fp.parts[i]) {
      try {
        const file = path.join(dir, name)
        let value
        if (i === 0) value = fromSqlite(file)
        else {
          const { profile, checksum } = JSON.parse(read(file))
          value = decode(JSON.stringify(profile), checksum)
        }
        choices.push({ value, source: i ? 'JSON' : 'SQLite' })
      } catch {
        /* An invalid file is never executed as a SQL script or used to update the profile. */
      }
    }
  if (!choices.length) throw Error('invalid')
  if (choices.length === 2 && JSON.stringify(choices[0].value) !== JSON.stringify(choices[1].value))
    throw Error('divergent')
  return { ...choices[0], degraded: choices.length === 1 && fp.parts[0] !== null && fp.parts[1] !== null }
}
function write(dir, fp, value) {
  const body = JSON.stringify(value),
    checksum = hash(body),
    tmp = fs.mkdtempSync(path.join(dir, '.forma-'))
  const paths = files.map((x) => path.join(tmp, x))
  try {
    const db = new DatabaseSync(paths[0])
    try {
      db.exec('CREATE TABLE profile(body TEXT NOT NULL, checksum TEXT NOT NULL) STRICT')
      db.prepare('INSERT INTO profile VALUES(?,?)').run(body, checksum)
    } finally {
      db.close()
    }
    fs.chmodSync(paths[0], 0o600)
    fs.writeFileSync(paths[1], JSON.stringify({ profile: value, checksum }), { mode: 0o600, flush: true })
    fs.writeFileSync(paths[2], markdown(value), { mode: 0o600, flush: true })
    const next = fingerprint(tmp)
    if (fingerprint(dir).key !== fp.key) throw Error('changed')
    // Publish SQLite last. Interrupted multi-file updates are detected at the next preview.
    for (const i of [2, 1, 0]) {
      const dest = path.join(dir, files[i])
      if (fp.parts[i] && hash(read(dest)) !== fp.parts[i]) throw Error('changed')
      if (fp.parts[i]) fs.renameSync(paths[i], dest)
      else {
        fs.linkSync(paths[i], dest)
        fs.unlinkSync(paths[i])
      }
    }
    return next.key
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true })
  }
}
function describe(p) {
  return {
    at: p.at,
    subjects: p.personal.subjects.map((x) => x.name),
    chats: p.personal.chats.length,
    entries: p.personal.entries.length,
  }
}
function portable(db, notify = () => {}, root) {
  let timer
  const config = () => db.get('portable')
  const cancel = () => {
    clearTimeout(timer)
    timer = null
  }
  // Local snapshots are independent of vault sync, and never include OAuth grants.
  const versions = () => db.get('versions') || []
  function checkpoint(force = false) {
    const index = versions()
    if (!force && index.length && Date.now() - index[0].at < 86400000) return
    const value = snapshot(db)
    if (
      !value.personal.subjects.length &&
      !value.personal.looseArticles?.length &&
      !value.personal.readerBooks?.length &&
      !value.personal.journal &&
      !value.personal.entries.length &&
      !value.personal.due.length &&
      !value.personal.chats.length &&
      !value.personal.schedules?.length &&
      !value.personal.rule
    )
      return
    const key = hash(JSON.stringify([value.personal, value.model]))
    if (index[0]?.key === key) return
    const next = [{ key, ...describe(value) }, ...index.filter((x) => x.key !== key)]
    db.transaction(() => {
      db.set('version:' + key, value)
      db.set('versions', next.slice(0, 10))
      for (const row of next.slice(10)) db.set('version:' + row.key, null)
    })
    if (root && next.length > 10) {
      try {
        require('./pdf-history.cjs').prune(db, root)
      } catch {
        /* Cleanup must never prevent saving the profile. */
      }
    }
  }
  function inspect() {
    const dir = db.get('folder'),
      state = config(),
      fp = fingerprint(dir)
    const owned = state?.dir === dir && state.key === fp.key
    const preview = {
      key: fp.key,
      empty: fp.empty,
      enabled: !!(owned && state.auto),
      canSave: owned || (fp.empty && !state),
      local: db.get('personal')?.subjects.length || 0,
      undo: db.get('undo')?.at,
    }
    if (fp.empty) return preview
    const { value, source, degraded } = load(dir, fp)
    return { ...preview, ...describe(value), source, degraded }
  }
  function save(key) {
    const state = config(),
      dir = db.get('folder'),
      fp = fingerprint(dir)
    if (fp.key !== key || (state ? state.dir !== dir || state.key !== key : !fp.empty)) throw Error('changed')
    const value = snapshot(db)
    const signature = hash(JSON.stringify([value.personal, value.model]))
    const next = signature === state?.signature ? key : write(dir, fp, value)
    db.set('portable', { auto: true, key: next, dir, signature, at: next === key ? state?.at : value.at })
    cancel()
    if (db.get('workspace') === 'folder') {
      try {
        const report = require('./journal.cjs').exportNotes(dir, value.personal, db)
        if (report.conflicts.length)
          notify(
            `Не перезаписаны заметки (${report.conflicts.length}): ${report.conflicts.slice(0, 2).join(', ')}. Проверь внешние изменения. Данные профиля сохранены.`,
          )
      } catch {
        notify('Не удалось обновить Markdown дневника. Профиль сохранён.')
      }
      try {
        require('./knowledge-export.cjs').refresh(db, dir, value.personal, notify)
      } catch {
        notify('Не удалось обновить карту знаний. Профиль сохранён.')
      }
    }
  }
  function flush() {
    cancel()
    const state = config()
    if (!state?.auto) return
    try {
      save(state.key)
    } catch {
      db.set('portable', { ...state, auto: false })
      notify(
        'Автокопирование остановлено. Проверь файлы Forma и доступ к папке в настройках. Локальные данные сохранены.',
      )
    }
  }
  function schedule() {
    if (!timer && config()?.auto) timer = setTimeout(flush, 4500)
  }
  function handle(task, data = {}) {
    try {
      if (task === 'history') return { versions: versions(), undo: db.get('undo')?.at }
      if (task === 'undo' || task === 'restore' || task === 'recover') {
        if (db.get('personal')?.timer) return { error: 'Сначала поставь таймер на паузу.' }
        const dir = db.get('folder')
        let value,
          active = null
        if (task === 'restore') {
          const fp = fingerprint(dir)
          if (data.key !== fp.key || fp.empty) throw Error('stale preview')
          const result = load(dir, fp)
          value = result.value
          if (fingerprint(dir).key !== data.key) throw Error('changed')
          if (!result.degraded && (!fp.parts[2] || fp.parts[2] === hash(markdown(value))))
            active = {
              dir,
              key: fp.key,
              auto: false,
              signature: fp.parts.every(Boolean) ? hash(JSON.stringify([value.personal, value.model])) : null,
            }
        } else {
          if (task === 'recover' && !versions().some((v) => v.key === data.key)) throw Error('version')
          value = validated(db.get(task === 'recover' ? 'version:' + data.key : 'undo'))
          if (value.at !== data.at) throw Error('stale undo')
        }
        // A single portable file also works without the individual Obsidian note files.
        for (const s of value.personal.subjects) {
          if (s.file && (!dir || !fs.existsSync(path.join(dir, `Forma-${s.id}.md`)))) delete s.file
        }
        const previous = snapshot(db)
        db.transaction(() => {
          db.set('undo', previous)
          db.set('personal', value.personal)
          db.set('model', value.model)
          db.set('portable', active)
        })
        cancel()
        return { restored: true }
      }
      if (task === 'enable') save(data.key)
      if (task === 'disable') {
        cancel()
        const state = config()
        if (state) db.set('portable', { ...state, auto: false })
      }
      return { backup: inspect() }
    } catch {
      return {
        error:
          'Не удалось проверить копию. Проверь доступ к папке, целостность и совпадение файлов. Попробуй другую папку с одной исправной копией.',
        undo: db.get('undo')?.at,
      }
    }
  }
  function detach() {
    cancel()
    db.set('portable', null)
  }
  return { handle, schedule, flush, detach, checkpoint }
}
module.exports = { validated, portable, snapshot, fingerprint, load, write, describe, hash, markdown }
