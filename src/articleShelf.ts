import type { Article } from './research.ts'
import type { State, Subject } from './domain.ts'
export type ArticleContext = Pick<Subject, 'name' | 'goal' | 'articles' | 'steps'>
export type ReaderTarget = { id?: string; query?: string; stepId?: string; pin?: string; answer?: number }
export type ArticleRow = { owner?: Subject; article: Article }
export const stages = ['На потом', 'Читаю', 'Прочитано'] as const
export function stage(a: Article) {
  if (a.finished ?? a.read.length === a.sections.length) return stages[2]
  return a.openedAt || a.read.length || a.index || a.history.length || a.pins?.length ? stages[1] : stages[0]
}
export function reviews(a: Article) {
  const pins = a.pins || []
  return [
    ...pins.map((p) => ({
      title: p.title,
      body: p.body,
      quote: p.quote,
      kind: p.kind,
      index: p.index,
      target: { id: a.id, pin: p.id },
    })),
    ...a.history.flatMap((h) =>
      pins.some(
        (p) =>
          p.kind === 'answer' &&
          p.index === h.index &&
          p.quote === h.quote &&
          p.body === h.answer &&
          (h.offset === undefined || h.offset === p.offset),
      )
        ? []
        : [
            {
              title: h.question,
              body: h.answer,
              quote: h.quote,
              kind: 'question',
              index: h.index,
              target: { id: a.id, answer: h.at },
            },
          ],
    ),
  ]
}
export function shelfRows(
  db: Pick<State, 'subjects' | 'looseArticles' | 'readerBooks'>,
  books = false,
): ArticleRow[] {
  return [
    ...((books ? db.readerBooks : db.looseArticles) || []).map((article) => ({ article })),
    ...db.subjects.flatMap((owner) =>
      ((books ? owner.readerBooks : owner.articles) || []).map((article) => ({ owner, article })),
    ),
  ].sort(
    (a, b) =>
      (b.article.openedAt || b.article.history[0]?.at || 0) -
      (a.article.openedAt || a.article.history[0]?.at || 0),
  )
}
export function locationLabel(a: Article, i = a.index) {
  return a.pdf ? `Стр. ${a.sections[i].page}` : `Фрагмент ${i + 1}`
}
