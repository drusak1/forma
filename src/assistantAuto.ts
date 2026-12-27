import { caution } from './habits.ts'
import { shift, uid, type Entry, type State, type Subject } from './domain.ts'
import { checklist, validDate, type HomeworkFile } from './homework.ts'
import { propose, commitWeeks, libraryItems, imported, type Intent } from './assistant.ts'
import { matchesLesson, type DzDraft } from './lessonDz.ts'
import { mapPrompt, parseMapping, parseSet, withExercises } from './taskSet.ts'
import type { Reply } from './platform.ts'

import { sheetTasks } from './sheetTasks.ts'
type Run = (op: string, data: unknown) => Promise<Reply>
export type Result = { message: string; where: string; day?: string; update?: (s: State) => State }
export type Undo = { label: string; restore: (s: State) => State }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
function requireSame(a: unknown, b: unknown) {
  if (!same(a, b))
    throw Error('Эти данные уже изменились. Чтобы не потерять правки, автоматическая отмена недоступна.')
}
// Only the changed fields are captured, never restore an earlier profile or replace lesson data.
export function inverse(before: State, after: State, label: string): Undo {
  const changes = after.subjects.flatMap((s, i) => {
    const prev = before.subjects[i]
    if (s === prev) return []
    if (!prev || prev.id !== s.id) throw Error('Изменился предмет.')
    return [
      {
        id: s.id,
        focus: s.focus !== prev.focus ? { old: prev.focus, expected: s.focus } : null,
        home: s.homework !== prev.homework ? { old: prev.homework, expected: s.homework } : null,
        plan: s.plans !== prev.plans ? { old: prev.plans, expected: s.plans } : null,
      },
    ]
  })
  const fields = (['schedules', 'readerBooks', 'looseArticles'] as const)
    .filter((k) => before[k] !== after[k] && !same(before[k], after[k]))
    .map((k) => ({ key: k, old: before[k], expected: after[k] }))
  return {
    label,
    restore(current) {
      const next = { ...current, subjects: current.subjects.slice() }
      for (const { key, old, expected } of fields) {
        requireSame(current[key], expected)
        if (old === undefined) delete next[key]
        else Object.assign(next, { [key]: old })
      }
      for (const c of changes) {
        const i = next.subjects.findIndex((s) => s.id === c.id && !s.archived)
        if (i < 0) throw Error('Предмет изменился.')
        const s = { ...next.subjects[i] }
        next.subjects[i] = s
        if (c.focus) {
          requireSame(s.focus, c.focus.expected)
          if (c.focus.old === undefined) delete s.focus
          else s.focus = c.focus.old
        }
        if (c.home) {
          requireSame(s.homework, c.home.expected)
          if (c.home.old === undefined) delete s.homework
          else s.homework = c.home.old
        }
        if (c.plan) {
          requireSame(s.plans, c.plan.expected)
          s.plans = c.plan.old
        }
      }
      return next
    },
  }
}
export function command(q: string) {
  const first = q.split('\n')[0].trim().toLowerCase()
  if (
    !first ||
    /[?？]/.test(first) ||
    /(?:^|\s)(?:не|нет|без сохранения|сначала|предлож\S*|покаж\S*|проверь|что|как(?!\s+(?:д\/?з|домашк))|сколько|если|можно|можешь|почему|хватит|пример\S*|отмен\S*|удал\S*|замен\S*|перенес\S*|убер\S*|очист\S*|сброс\S*|измени\S*|отмет\S*|пропуст\S*|закрой)(?=[\s,.:;]|$)/iu.test(
      first,
    )
  )
    return false
  return (
    /^(?:(?:пожалуйста|давай)[ ,]+)*(?:добавь|запиши|запланируй|создай|поставь|назначь|раскидай|распредели|разнеси|разложи|сделай|загрузи|импортируй|синхронизируй|синк|синхронизация|внеси|составь|хочу (?:изучать|учить|заниматься)|д\/?з|домашка)(?:[\s,:]|$)/iu.test(
      first,
    ) || /^[\p{L} -]{2,40}\s+[1-7]\s+раз\S*\s+в неделю/iu.test(first)
  )
}
function change(course: Subject, next: Subject) {
  return (d: State) => {
    const s = d.subjects.find((s) => s.id === course.id && !s.archived)
    if (!s || !same(s.homework, course.homework) || !same(s.steps, course.steps))
      throw Error('Пока я работал, план или домашка изменились. Повтори команду.')
    return { ...d, subjects: d.subjects.map((t) => (t === s ? { ...s, homework: next.homework } : t)) }
  }
}
const home = (message: string, update?: Result['update']): Result => ({ message, where: 'Домашка', update })
async function sets(
  q: string,
  v: DzDraft,
  s: Subject,
  run: Run,
  mapping: string,
): Promise<Result | undefined> {
  if (v.filter || !s.steps?.length) return
  let body = ''
  if (v.setFiles?.length) {
    const r = await run('homework-text', { subject: s.id, fileIds: v.setFiles, forTasks: true })
    if (!r.value) throw Error(r.error || 'Не удалось прочитать список.')
    body = r.value
  } else if (q.includes('\n')) body = q.split('\n').slice(1).join('\n')
  else {
    const names = (await run('task-sets', { op: 'list' })).setNames || [],
      matches = names.filter((n) => q.toLowerCase().includes(n.replace(/\.\w+$/, '').toLowerCase()))
    if (matches.length !== 1) return
    const r = await run('task-sets', { op: 'read', name: matches[0] })
    if (!r.value) throw Error(r.error || 'Список недоступен.')
    body = r.value
  }
  const parsed = parseSet(body, s)
  if (parsed.invalid) return
  const rows = parsed.rows,
    skipped = parsed.skipped
  if (!rows.length)
    return skipped ? home('Новых задач нет. Повторы и выполненные пункты пропущены.') : undefined
  if (mapping) {
    for (let i = 0; i < rows.length; i += 50) {
      const portion = rows.slice(i, i + 50)
      const reply = await run('ask', { model: mapping, messages: mapPrompt(s.steps, portion) })
      if (!reply.answer) throw Error('Не удалось распределить задания. Ничего не добавлено.')
      const ids = parseMapping(reply.answer, s.steps, portion.length)
      portion.forEach((r, j) => (r.lesson = ids[j]))
    }
  }
  const chosen = rows.filter((r) => r.lesson),
    left = rows.length - chosen.length
  if (!chosen.length || (left && /(?:^|\s)(?:все|целиком|полностью)(?=\s|$)/iu.test(q.split('\n')[0]))) return
  const next = withExercises(
    s,
    chosen,
    v.due,
    /препод|репетитор/i.test(q.split('\n')[0]) ? 'teacher' : 'agent',
  )
  return home(
    `${s.name}: добавил ${chosen.length} задач по урокам (${new Set(chosen.map((t) => t.lesson)).size}). Без урока: ${left}, пропущено повторов и отмеченных: ${skipped}.`,
    change(s, next),
  )
}
export async function execute(
  q: string,
  intent: Intent,
  db: State,
  today: string,
  entries: Entry[],
  files: HomeworkFile[],
  run: Run,
  mapping = '',
  sheetModel = '',
): Promise<Result | undefined> {
  if (!command(q) || intent.type === 'ask') return
  if (q.includes('\n') && intent.type !== 'homework' && !(intent.type === 'lessons' && intent.list)) return
  if (/(?:^|\s)(?:кроме|только|исключая|вместо|не надо|потом|или)(?:\s|$)/iu.test(q.split('\n')[0])) return
  const first = q.split('\n')[0]
  if (intent.type === 'calendar' && /(?:дз|домашк|синк)/i.test(first)) return
  if (intent.type !== 'calendar' && /в неделю|календар/iu.test(first)) return
  if (intent.type === 'sync') {
    if (files.length || intent.hint || !/(?:синк|синхрон|импортируй)/i.test(first)) return
    if (!(await run('assistant-sync', { op: 'folder' })).value) return
    const r = await run('assistant-sync', { op: 'scan', reuse: true, hint: '', links: /ссылк/i.test(first) }),
      scan = r.syncScan
    if (!scan) throw Error(r.error || 'Проверь доступ к папке.')
    const articles = /стать/i.test(first),
      books = /книг/i.test(first)
    const rows = scan.rows.filter(
      (r) => articles === books || (books ? r.kind === 'book' : r.kind === 'article'),
    )
    if (scan.limited || rows.reduce((n, r) => n + (r.count || 1), 0) > 280000) return
    if (!rows.length)
      return {
        where: articles ? 'Статьи' : 'Книги',
        message: `${scan.folder}: новых материалов нет. Пропущено: ${scan.skipped}.`,
      }
    const items = libraryItems(rows),
      test = imported(db, items)
    if ([test.looseArticles, test.readerBooks].some((a) => new Blob([JSON.stringify(a)]).size > 8000000))
      return
    const result = await run('assistant-sync', {
      op: 'store',
      id: scan.id,
      items: rows.map(({ token, kind }) => ({ token, kind })),
    })
    if (!result.syncStored) throw Error(result.error || 'Файлы недоступны.')
    const n = items.filter((i) => i.book).length
    return {
      where: n ? 'Книги' : 'Статьи',
      message: `${scan.folder}: добавил книг ${n}, статей и ссылок ${items.length - n}. Пропущено: ${scan.skipped}. Отмена уберёт записи, не файлы.`,
      update(d) {
        requireSame(db.readerBooks, d.readerBooks)
        requireSame(db.looseArticles, d.looseArticles)
        return imported(d, items)
      },
    }
  }
  const s = db.subjects.find((x) => x.id === intent.subject && !x.archived)
  if (!s) return
  if (intent.type === 'calendar') {
    if (
      !/(?:\d\s*(?:раз|дн|занят|урок|трениров|р\/н)|понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресен)/i.test(
        first,
      ) ||
      /\d:\d|завтра|сегодня|\d{4}-\d{2}-\d{2}/i.test(first)
    )
      return
    if (caution(db, today, intent.subject, intent.days, intent.minutes, intent.start)) return
    const weeks = propose(db, today, entries, intent)
    if (!weeks.length || weeks.some((w) => w.missing || w.extended.length)) return
    const days = weeks.flatMap((w) => w.added.map((d) => shift(w.schedule.week, d)))
    if (!days.length)
      return {
        where: 'Календарь',
        message: 'Свободных назначений не требуется: в эти недели уже достаточно занятий.',
      }
    return {
      where: 'Календарь',
      day: days[0],
      message: `${s.name}: добавил занятий ${days.length} по ${intent.minutes} мин, ${intent.days} дн./нед. на ${intent.weeks} нед. с ${intent.start}.`,
      update(d) {
        requireSame(d.schedules, db.schedules)
        requireSame(
          d.subjects.map((t) => [t.id, t.plans]),
          db.subjects.map((t) => [t.id, t.plans]),
        )
        return commitWeeks(d, intent, weeks)
      },
    }
  }
  if (
    (intent.due && !validDate(intent.due)) ||
    (!intent.due &&
      /(?:сегодня|завтра|\d{1,2}[./]\d{1,2}|\d{4}-\d{2}-\d{2}|\d{1,2}-\d{1,2}-\d{4}|(?:к|до|на) (?:понедельн|вторник|сред|четверг|пятниц|суббот|воскресен))/iu.test(
        first,
      ))
  )
    return
  if (intent.type === 'homework') {
    if (!files.length && /^(?:по|для)\s+\S+\s+(?:на|до|к)\s+\S+$/iu.test(intent.text.trim())) return
    if (files.length && !/(?:д\/?з|домаш|прикрепи)/iu.test(first)) return
    if (!files.length && (!intent.text.trim() || /^(?:на|к|до)\s+\S+$/iu.test(intent.text.trim()))) return
    const body = intent.text.trim() || files.map((f) => f.name).join(', ')
    if (
      !body ||
      body.length > 6000 ||
      (!files.length && /^(?:по|для)\s+[^:]+$/iu.test(body) && !/[0-9]/.test(body)) ||
      /распознай|извлеки|разбери/iu.test(first)
    )
      return
    if (
      s.homework?.some(
        (t) =>
          t.text === body &&
          (t.due || '') === intent.due &&
          same(
            t.files?.map((f) => f.name) || [],
            files.map((f) => f.name),
          ),
      )
    )
      return home('Такая домашка уже есть, дубликат не добавлен.')
    const task = checklist(
      {
        id: uid(),
        text: body,
        source: 'teacher',
        due: intent.due || undefined,
        done: false,
        created: Date.now(),
        files: files.length ? files : undefined,
      },
      body,
      !!intent.text.trim(),
    )
    return home(
      `${s.name}: добавил ДЗ · ${task.items?.length || 1} пунктов, файлов ${files.length}${intent.due ? ' · до ' + intent.due : ''}.`,
      change(s, { ...s, homework: [task, ...(s.homework || [])] }),
    )
  }
  if (intent.vault || intent.ambiguous || /решени[яеи]|ответ[аы]?|solution/iu.test(first)) return
  if (intent.list) return sets(q, intent, s, run, mapping)
  if (!intent.filter && !/(?:^|\s)(?:все|всё|всю|всех|кажд\S*)(?:\s|$)/iu.test(first)) return
  const res = await run('homework-lessons', { op: 'list', subject: s.id })
  if (!res.lessonTasks) throw Error(res.error || 'Материалы недоступны.')
  const eligible = /pdf|пдф/i.test(first)
    ? res.lessonTasks.filter((r) => /\.pdf$/i.test(r.name))
    : res.lessonTasks
  const groups = eligible
    .map((r) => ({
      ...r,
      links: r.links.filter((t) => matchesLesson(r, t, intent.filter) && t.available && !t.assigned),
    }))
    .filter((r) => r.links.length)
  if (!groups.length) {
    const linked = eligible.flatMap((r) => r.links.filter((l) => matchesLesson(r, l, intent.filter)))
    if (linked.length && linked.every((l) => l.assigned))
      return home('Все подходящие материалы уже назначены.')
    return
  }
  if (groups.length > 80) return
  const selected = await run('homework-lessons', {
    op: 'prepare',
    subject: s.id,
    groups: groups.map((g) => g.links.map((l) => l.item)),
  })
  if (!selected.homeworkFiles) throw Error(selected.error || 'Перепроверь материалы.')
  const result = await sheetTasks(s, groups, selected, intent.due, run, sheetModel)
  return home(result.message, change(s, result.next))
}
