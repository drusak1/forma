import { useMemo, useState } from 'react'
import { BookOpen, Check, FileCode2, ListChecks } from 'lucide-react'
import { Modal, Rich } from './ui.tsx'
import { suggestions } from './extract.ts'
import { HtmlNote } from './HtmlNote.tsx'
import type { Step, Subject, Chat } from './domain.ts'

export function AnswerActions({
  subject,
  chat,
  text,
  saveNote,
  archive,
  add,
  model,
  generationName,
  blocked,
  settings,
}: {
  subject: Subject
  chat: Chat
  text: string
  archive: (title: string, body: string) => string
  saveNote: (v: string) => boolean
  add: (v: Step[]) => boolean
  model: string
  generationName: string
  blocked: boolean
  settings: () => void
}) {
  const [panel, show] = useState(''),
    [fragment, edit] = useState(''),
    [last, saved] = useState(''),
    [reading, preview] = useState(false)
  const items = useMemo(() => suggestions(text, subject.steps || []), [text, subject.steps])
  const fresh = items.filter((x) => !x.existing),
    existing = items.length - fresh.length
  const [selected, select] = useState<string[]>([])
  const included = subject.note.includes(text.trim()),
    partial = !included && last && subject.note.includes(last)
  const duplicate = fragment.trim() && subject.note.includes(fragment.trim())
  const chosen = fresh.filter((x) => selected.includes(x.step.id))
  const close = () => show('')
  return (
    <div className="answer-tools">
      <details className="answer-more">
        <summary>Ещё</summary>
        <button
          className="link"
          onClick={() => {
            edit(partial ? last : text)
            preview(true)
            show('note')
          }}
        >
          {included || partial ? <Check /> : <BookOpen />}
          {included ? 'Ответ в конспекте' : partial ? 'Фрагмент в конспекте' : 'В конспект…'}
        </button>
        {items.length > 0 && (
          <button
            className="link"
            onClick={() => {
              select(
                fresh
                  .filter((x) => x.next)
                  .slice(0, 1)
                  .map((x) => x.step.id),
              )
              show('plan')
            }}
          >
            <ListChecks />
            {`В маршруте: ${existing} из ${items.length}`}
          </button>
        )}
      </details>
      <button className="link" onClick={() => show('html')}>
        <FileCode2 />
        HTML-конспект
      </button>
      {panel === 'note' && (
        <Modal title="В конспект предмета" close={close}>
          <div className="answer-preview">
            <b>{subject.name} · Markdown</b>
            <small>
              В конец конспекта добавится только текст ниже. По умолчанию это весь ответ тьютора, без другой
              переписки. Маршрут не изменится.
            </small>
            <button className="link" onClick={() => preview(!reading)}>
              {reading ? 'Изменить фрагмент' : 'Предпросмотр'}
            </button>
            {reading ? (
              <div className="note-sample">
                <Rich text={fragment} />
              </div>
            ) : (
              <textarea
                aria-label="Фрагмент для конспекта"
                rows={10}
                value={fragment}
                onChange={(e) => edit(e.target.value)}
              />
            )}
            {duplicate && <small>Этот текст уже есть в конспекте.</small>}
            <button
              className="primary"
              disabled={!fragment.trim() || !!duplicate}
              onClick={() => {
                if (saveNote(fragment.trim())) {
                  saved(fragment.trim())
                  close()
                }
              }}
            >
              Добавить в конец конспекта
            </button>
          </div>
        </Modal>
      )}
      {panel === 'plan' && (
        <Modal title="Темы из ответа" close={close}>
          <div className="answer-preview">
            <b>{subject.name} · Маршрут</b>
            <small>
              Forma нашла эти пункты в тексте ответа. Проверь выбор: добавятся только отмеченные новые темы.
              Существующий прогресс не изменится.
            </small>
            <div className="topic-options">
              {items.map(({ step, existing, next }) => (
                <label key={step.id} className="row">
                  <input
                    type="checkbox"
                    disabled={!!existing}
                    checked={!!existing || selected.includes(step.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked ? [...selected, step.id] : selected.filter((id) => id !== step.id),
                      )
                    }
                  />
                  <span>
                    {step.title}
                    <small>
                      {existing
                        ? `Уже в маршруте · ${existing.track} · ${existing.done ? 'пройдено' : 'в плане'}`
                        : step.done
                          ? 'При выборе добавится как пройденное'
                          : next
                            ? 'Следующее занятие · в план'
                            : `${step.track} · в план`}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            <button
              className="primary"
              disabled={!chosen.length}
              onClick={() => {
                if (add(chosen.map((x) => x.step))) close()
              }}
            >
              {fresh.length ? `Добавить в маршрут: ${chosen.length}` : 'Всё уже в маршруте'}
            </button>
          </div>
        </Modal>
      )}
      {panel === 'html' && (
        <HtmlNote
          chat={chat}
          archive={archive}
          text={text}
          subject={subject}
          model={model}
          generationName={generationName}
          blocked={blocked}
          close={close}
          settings={() => {
            close()
            settings()
          }}
        />
      )}
    </div>
  )
}
