import { TaskLink } from './TaskSets.tsx'
import { TutorApproach } from './TutorApproach.tsx'
import type { Style } from './tutor.ts'
import { useMemo, useState } from 'react'
import { ArrowUpRight, BookOpen, Check, ChevronRight, FileText, Network, X } from 'lucide-react'
import { dateText, type Chat, type State, type Subject } from './domain.ts'
import { results } from './learning.ts'
import { stepForChat } from './plan.ts'
import { lessonMemory } from './adaptation.ts'
import { topicHistory } from './topic.ts'
import { action } from './platform.ts'
import { LessonFiles } from './LessonFiles.tsx'
import { clockText, type timeReport } from './timing.ts'
import './lesson-rail.css'

function reveal(turn: number) {
  const message = document.getElementById(`lesson-turn-${turn}`)
  message?.focus({ preventScroll: true })
  message?.scrollIntoView({ block: 'center' })
}

export function LessonRail({
  db,
  subject,
  chat,
  report,
  files,
  graph,
  article,
  notebook,
  rules,
  style,
  now,
  close,
}: {
  db: State
  subject: Subject
  chat: Chat
  report: ReturnType<typeof timeReport>
  files: boolean
  graph: (step: string) => void
  article: (options: { id?: string; stepId: string }) => void
  notebook: () => void
  rules: () => void
  style: (v: Style) => void
  now: number
  close: () => void
}) {
  const [error, warn] = useState('')
  const step = stepForChat(subject, chat)
  const history = useMemo(
    () => (step && !chat.fresh ? topicHistory(db, subject, step) : undefined),
    [db, subject, step, chat.fresh],
  )
  const plan = subject.steps || []
  const scoped = useMemo(
    () => history?.attempts || lessonMemory(db, subject, chat).attempts,
    [history, db, subject, chat],
  )
  const attempts = scoped.filter((a) => a.chat === chat.id)
  const next = plan.slice(step ? plan.indexOf(step) + 1 : 0).find((t) => !t.done)
  const hasAssessment = step?.done || step?.partial !== undefined || !!chat.progress
  const covered = step?.done ? 100 : Math.max(step?.partial || 0, chat.progress?.topic || 0)
  const [fileError, fileWarn] = useState('')
  const current = chat.messages.at(-1)
  const task = chat.outcome === undefined && current?.role === 'assistant' && current.task
  const readings =
    history?.readings || subject.readings?.filter((r) => !r.trashed && r.chatId === chat.id) || []
  return (
    <section className="lesson-rail" aria-label="Обзор занятия">
      <header>
        <h2>Занятие</h2>
        <button className="icon" title="Свернуть обзор" onClick={close}>
          <X />
        </button>
      </header>
      <div className="rail-block rail-overview">
        <small>
          {chat.fresh
            ? 'С чистого листа'
            : step
              ? `${step.track} · ${plan.indexOf(step) + 1} из ${plan.length}`
              : chat.reviewId
                ? 'Повторение'
                : 'Вне плана'}
        </small>
        <h3>{step?.title || chat.title}</h3>
        {step &&
          !chat.fresh &&
          subject.homework
            ?.filter((h) => h.lessonIds?.includes(step.id))
            .map((h) => (
              <div key={h.id}>
                <small>ДЗ · {h.done ? 'выполнено' : 'не выполнено'}</small>
                <b>
                  {h.items ? (
                    h.items.map((row, i) => (
                      <div key={i}>
                        {row.done ? '✓ ' : ''}
                        <TaskLink text={row.text} />
                      </div>
                    ))
                  ) : (
                    <TaskLink text={h.text} />
                  )}
                </b>
                {h.files?.map((f) => (
                  <button
                    className="link"
                    key={f.id}
                    onClick={async () => {
                      const r = await action(/\.pdf$/i.test(f.name) ? 'homework-open-pdf' : 'homework-show', {
                        subject: subject.id,
                        id: f.id,
                      })
                      fileWarn(r.error || '')
                    }}
                  >
                    {/\.pdf$/i.test(f.name) ? 'Открыть PDF' : 'В Finder'} · {f.name}
                  </button>
                ))}
              </div>
            ))}
        {fileError && <small>{fileError}</small>}
        {step && !chat.fresh && (
          <>
            {hasAssessment ? (
              <div className="row">
                <progress className="flex" aria-label="Покрытие темы" value={covered} max={100} />
                <b>{covered}%</b>
              </div>
            ) : (
              <small>Тема пока без оценки</small>
            )}
            {hasAssessment && (
              <small>{step.done ? history?.status : chat.progress?.reason || history?.status}</small>
            )}
          </>
        )}
        <div className="rail-time">
          <span>
            {chat.outcome !== undefined ? 'Завершено' : db.timer?.chat === chat.id ? 'Идёт занятие' : 'Пауза'}
          </span>
          <b>
            {clockText(report.lessonSeconds)}
            {chat.budget ? ` / ${chat.budget} мин` : ''}
          </b>
        </div>
      </div>
      {chat.outcome === undefined && !subject.archived && (
        <TutorApproach
          s={subject}
          chat={chat}
          attempts={scoped}
          globalRule={db.rule}
          rules={rules}
          style={style}
          now={now}
        />
      )}
      {!!chat.progress?.plan.length && (
        <div className="rail-block">
          <b>План занятия</b>
          {chat.progress.plan.map((item, i) => (
            <div key={i} className="rail-step" data-done={!!item.turn}>
              <span>{item.turn ? <Check /> : i + 1}</span>
              {item.turn && chat.messages[item.turn - 1]?.role === 'user' ? (
                <button
                  className="link rail-jump"
                  onClick={() => reveal(item.turn)}
                  title="Показать ответ в чате"
                >
                  {item.label}
                </button>
              ) : (
                item.label
              )}
            </div>
          ))}
        </div>
      )}
      {(task || report.tasks.length > 0 || attempts.length > 0) && (
        <div className="rail-block">
          <b>Задачи</b>
          {task && (
            <div>
              <small>Сейчас</small>
              {task}
            </div>
          )}
          {report.tasks.map((t) => (
            <div className="row" key={t.name}>
              <span className="flex">{t.name}</span>
              <small>{clockText(t.seconds)}</small>
            </div>
          ))}
          {attempts.map((a) => (
            <div key={a.id}>
              <button
                className="link rail-jump"
                onClick={() => reveal(a.turn)}
                title="Показать попытку в чате"
              >
                {a.task}
              </button>
              <small>
                {results[a.result]} · {a.skill}
              </small>
            </div>
          ))}
        </div>
      )}
      {chat.fresh ? (
        <small>Здесь нет прошлых решений, конспектов и материалов. Попробуй решить самостоятельно.</small>
      ) : (
        <>
          <div className="rail-block">
            <b>{step ? 'Материалы темы' : 'Материалы занятия'}</b>
            {files && step && chat.stepId === step.id && !subject.archived && (
              <LessonFiles id={subject.id} step={step} />
            )}
            {files &&
              readings.map((r) => (
                <button
                  className="link"
                  key={r.id}
                  onClick={async () => {
                    const response = await action('reading-open', { subject: subject.id, id: r.id })
                    warn(response.error || '')
                  }}
                >
                  <BookOpen />
                  <span className="flex">
                    {r.kind === 'lesson' ? 'Конспект' : 'Итог'} · {r.title}
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
            {error && <small role="alert">{error}</small>}
            {files &&
              step &&
              history?.articles.map((a) => (
                <button className="link" key={a.id} onClick={() => article({ id: a.id, stepId: step.id })}>
                  <FileText />
                  Статья · {a.title}
                </button>
              ))}
            {files && step && !subject.archived && (
              <button className="link" onClick={() => article({ stepId: step.id })}>
                <FileText />
                Добавить статью
              </button>
            )}
            <button className="link" onClick={notebook}>
              <BookOpen />
              Конспекты предмета
            </button>
          </div>
          {history && (!!history.errors.length || !!history.due.length) && (
            <div className="rail-block">
              {!!history.errors.length && (
                <details>
                  <summary>Открытые ошибки · {history.errors.length}</summary>
                  {history.errors.map((a) => (
                    <p key={a.id}>
                      {a.task} · {a.error}
                    </p>
                  ))}
                </details>
              )}
              {history.due.map((d) => (
                <div key={d.id}>
                  <small>Повтор · {dateText(d.date)}</small>
                  {d.title}
                </div>
              ))}
            </div>
          )}
          {!!plan.length && (
            <div className="rail-block">
              <button className="link" onClick={() => graph(step?.id || '')}>
                <Network />
                Граф обучения
              </button>
              {next && (
                <button className="rail-next" onClick={() => graph(next.id)}>
                  <span className="flex">
                    <small>Дальше по плану</small>
                    {next.title}
                  </span>
                  <ChevronRight />
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}
