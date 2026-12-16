import { useEffect, useState } from 'react'
import { BookOpen, X } from 'lucide-react'
import { Modal } from './ui.tsx'
import { action, type Reply } from './platform.ts'
import type { Step } from './domain.ts'
import { fileRoles as roles } from './obsidian.ts'
export function LessonFiles({ id, step }: { id: string; step: Step }) {
  const [open, show] = useState(false)
  return (
    <>
      <button
        className="link lesson-files"
        title="Материалы урока"
        aria-label={'Материалы: ' + step.title}
        onClick={() => show(true)}
      >
        <BookOpen />
        Материалы
      </button>
      {open && <Manage key={step.id} id={id} step={step} close={() => show(false)} />}
    </>
  )
}
function Manage({ id, step, close }: { id: string; step: Step; close: () => void }) {
  const [items, set] = useState<Reply['handouts']>(),
    [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [role, select] = useState('theory')
  async function request(op: string, item?: string, selected = role) {
    wait(true)
    warn('')
    const r = await action('materials', { op, id, step: step.id, role: selected, item })
    if (r.error) warn(r.error)
    if (r.handouts) set(r.handouts)
    wait(false)
  }
  useEffect(() => {
    void request('lesson-list')
  }, [])
  return (
    <Modal title="Материалы урока" close={close}>
      <section className="stack lesson-resources">
        <b>{step.title}</b>
        <small>
          В чат автоматически попадает только теория этой темы. Практика, сверка с решением и поиск в книгах
          включаются для одного сообщения. Изменения сохраняются на этом Mac сразу.
        </small>
        {error && <p role="alert">{error}</p>}
        {items?.length === 0 && <p>Файлы не прикреплены. Можно добавить короткую заметку или PDF.</p>}
        {items?.map((x) => (
          <div className="lesson-resource" key={x.id}>
            <div className="row">
              <div className="flex">
                {x.name}
                <small>
                  {x.pages ? `${x.pages} стр. · ` : ''}
                  {x.error ||
                    (x.role === 'solution'
                      ? 'Только для сверки'
                      : `${x.text?.length.toLocaleString('ru-RU')} зн.`)}
                </small>
              </div>
              <select
                aria-label={'Назначение: ' + x.name}
                value={x.role}
                disabled={busy}
                onChange={(e) => request('lesson-role', x.id, e.target.value)}
              >
                {Object.entries(roles).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                className="icon"
                title="Открепить"
                disabled={busy}
                onClick={() => {
                  if (confirm('Убрать материал из урока? Файл на диске не изменится.'))
                    void request('lesson-remove', x.id)
                }}
              >
                <X />
              </button>
            </div>
            {x.text && x.role !== 'solution' && (
              <details>
                <summary>Посмотреть текст</summary>
                <p>{x.text}</p>
              </details>
            )}
          </div>
        ))}
        <div className="row">
          <select aria-label="Роль нового материала" value={role} onChange={(e) => select(e.target.value)}>
            {Object.entries(roles).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          <button className="outline" disabled={busy} onClick={() => request('lesson-add')}>
            {busy ? 'Загружаю…' : 'Добавить файл'}
          </button>
        </div>
        <small>
          MD, TXT или текстовый PDF до 24 страниц и 12 МБ. До 32 000 знаков на вопрос, включая подписи файлов.
          Длинные материалы могут быть сокращены.
        </small>
      </section>
    </Modal>
  )
}
