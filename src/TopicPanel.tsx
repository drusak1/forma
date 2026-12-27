import { chapterIndex, extraTopics } from './connections.ts'
import { LabButton } from './Workshop.tsx'
import { LessonFiles } from './LessonFiles.tsx'
import { useMemo, useState } from 'react'
import { BookOpen, PencilLine, Play, RotateCcw } from 'lucide-react'
import { dateText, type State, type Subject, type Step, type Chat, type Due } from './domain.ts'
import type { Attempt } from './learning.ts'
import { action } from './platform.ts'
import { stepForChat } from './plan.ts'
import { topicHistory } from './topic.ts'
import { TopicHistory } from './TopicHistory.tsx'
import { TopicLab } from './TopicLab.tsx'
import type { roadmap } from './graph.ts'

type Node = ReturnType<typeof roadmap>[number]
export type TopicActions = {
  files?: boolean
  db: State
  subject: Subject
  openChat: (id: string) => void
  readArticle?: (options: { id?: string; stepId?: string }) => void
  start: (step: Step, pending?: Chat) => void
  review: (d: Due) => void
  retry: (a: Attempt) => void
  study: (step: Step, explain: boolean, material?: string) => void
}
export function TopicPanel({
  files,
  db,
  subject,
  openChat,
  readArticle,
  start,
  review,
  retry,
  study,
  focus,
  related,
  next,
  go,
  edit,
}: TopicActions & {
  focus: Node
  related: Node[]
  next?: Step
  go: (id: string) => void
  edit: () => void
}) {
  const step = focus.step
  const extras = extraTopics(step, subject.steps || []).filter(
    ({ step: t }) => !related.some((n) => n.step.id === t.id),
  )
  const links = useMemo(() => chapterIndex(subject).fromStep(step), [subject, step])
  const history = topicHistory(db, subject, step)
  const { attempts, errors, due, articles, readings } = history
  const pending = history.chats.find(
    (c) => c.outcome === undefined && stepForChat(subject, c)?.id === step.id,
  )
  const [error, warn] = useState('')
  const [sections, showSections] = useState<{ title: string; text: string }[]>()
  const latest = readings.find((r) => r.kind === 'lesson')
  const needsHelp = attempts[0] && attempts[0].result < 3
  const openReading = async (id: string, section?: number) => {
    const result = await action('reading-open', { subject: subject.id, id, section })
    warn(result.error || '')
  }
  return (
    <section className="topic-panel" aria-label="Карточка темы">
      <div>
        <small>
          Тема {focus.i + 1} · {step.track}
        </small>
        <h3>{step.title}</h3>
        <strong>
          {step.done
            ? 'Пройдено'
            : step.partial
              ? `${step.partial}% в работе`
              : step === next
                ? 'Следующая тема'
                : 'В плане'}
        </strong>
        <p>{history.status}</p>
        <TopicHistory history={history} step={step} open={openChat} review={review} retry={retry} />
        {!!attempts.length && (
          <small>
            Самостоятельно: {attempts.filter((a) => a.result === 3).length} из {attempts.length} · открытых
            ошибок: {errors.length}
          </small>
        )}
      </div>
      {!subject.archived && (
        <div className="topic-actions">
          <button className="primary" onClick={() => start(step, pending)}>
            {pending ? (
              <>
                <Play />
                Продолжить
              </>
            ) : step.done ? (
              <>
                <RotateCcw />
                Повторить
              </>
            ) : (
              <>
                <Play />
                Начать занятие
              </>
            )}
          </button>
          {!!due.length && (
            <button className="outline" onClick={() => review(due[0])}>
              Повтор · {dateText(due[0].date)} · {due[0].title}
            </button>
          )}
          {!step.practice && (
            <>
              <small>
                {needsHelp
                  ? 'Последняя попытка не была самостоятельной. Можно сначала разобрать пример.'
                  : attempts[0]
                    ? 'Последняя попытка самостоятельная. Попробуй новый пример.'
                    : 'Как начать новое занятие?'}
              </small>
              <div className="row">
                <button className={needsHelp ? 'outline' : 'link'} onClick={() => study(step, true)}>
                  Разобрать идею
                </button>
                <button className={!needsHelp ? 'outline' : 'link'} onClick={() => study(step, false)}>
                  К практике
                </button>
              </div>
            </>
          )}
        </div>
      )}
      <div>
        <header>
          <b>Связанные темы</b>
          <button className="link" onClick={edit}>
            <PencilLine />
            Связи
          </button>
        </header>
        {related.map((n) => {
          const from = focus.parents.indexOf(n.step.id)
          const why = from >= 0 ? focus.reasons[from] : n.reasons[n.parents.indexOf(step.id)]
          return (
            <button
              className="topic-relative"
              key={n.step.id}
              title={n.step.title}
              onClick={() => go(n.step.id)}
            >
              <b>
                {from >= 0 ? '← ' : '→ '}
                {n.label}
              </b>
              <small>{why}</small>
            </button>
          )
        })}
        {!!extras.length && (
          <>
            <small>По смыслу · не меняет порядок занятий</small>
            {extras.map(({ step: t, reason }) => (
              <button type="button" className="topic-relative extra" key={t.id} onClick={() => go(t.id)}>
                <b>↔ {t.short || t.graphHint?.short || t.title}</b>
                <small>{reason}</small>
              </button>
            ))}
          </>
        )}
        {!related.length && !extras.length && <small>Связей нет. Любую тему можно начать сразу.</small>}
      </div>
      <div>
        <header>
          <b>Материалы</b>
          {readArticle && (
            <button className="link" onClick={() => readArticle({ stepId: step.id })}>
              <BookOpen />
              Добавить статью
            </button>
          )}
        </header>
        {files && <LessonFiles key={step.id} id={subject.id} step={step} />}
        {error && <p role="alert">{error}</p>}
        {latest && (
          <div className="topic-reading">
            <button className="link" onClick={() => openReading(latest.id)}>
              Последний конспект · {latest.title}
            </button>
            {!step.practice && !subject.archived && (
              <button
                className="link"
                onClick={async () => {
                  if (sections) return showSections(undefined)
                  const result = await action('lesson-preview', latest.body)
                  warn(result.error || '')
                  showSections(result.lesson?.sections)
                }}
              >
                Практика по конспекту
              </button>
            )}
            {sections && (
              <>
                <small>Выбери раздел. В черновик попадёт до 1 500 знаков, без ответов на тест.</small>
                {sections.map((section, i) => (
                  <button
                    key={i}
                    className="link"
                    onClick={() =>
                      study(
                        step,
                        false,
                        `Конспект «${latest.title}», ${section.title}: ${section.text.slice(0, 1500)}`,
                      )
                    }
                  >
                    {section.title} →
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        {!!links.length && (
          <div className="reading-connections">
            <small>Из других тем</small>
            {links.slice(0, 5).map((link) => (
              <button className="link" key={link.id} onClick={() => openReading(link.id, link.section)}>
                {link.title}
                <small>{link.reason}</small>
              </button>
            ))}
          </div>
        )}
        {readArticle &&
          articles.map((a) => (
            <button className="link" key={a.id} onClick={() => readArticle({ id: a.id, stepId: step.id })}>
              Статья · {a.title} · {a.index + 1}/{a.sections.length}
            </button>
          ))}
        {readings.length > Number(!!latest) && (
          <details>
            <summary>Другие материалы и итоги</summary>
            {readings
              .filter((r) => r !== latest)
              .map((r) => (
                <button className="link" key={r.id} onClick={() => openReading(r.id)}>
                  {r.kind === 'lesson' ? 'Конспект' : 'Итог'} · {r.title}
                </button>
              ))}
          </details>
        )}
        {!readings.length && !articles.length && (
          <small>Здесь появятся конспекты и итоги занятий по теме.</small>
        )}
        <LabButton topic={step.title} />
        <TopicLab
          step={step}
          practice={subject.archived || step.practice ? undefined : (example) => study(step, false, example)}
        />
      </div>
    </section>
  )
}
