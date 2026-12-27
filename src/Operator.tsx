import { memo, useEffect, useRef, useState } from 'react'
import { ArrowUp, FolderOpen, Ellipsis } from 'lucide-react'
import { recoverPlan } from './focus.ts'

import { Modal, Rich } from './ui.tsx'
import { action, type Reply } from './platform.ts'
import type { State, Entry } from './domain.ts'
import { operate, type Turn, type Proposal } from './operator.ts'
import { inverse, type Undo } from './assistantAuto.ts'

type Props = {
  turns: Turn[]
  setTurns: (next: Turn[]) => void
  db: State
  today: string
  entries: Entry[]
  model: string
  blocked: boolean
  direct: boolean
  enable: (on: boolean) => void
  undo: React.MutableRefObject<Undo | null>
  apply: (f: (s: State) => State, op?: { ticket?: string }) => boolean
  back: () => void
  close: () => void
  open: (where: string, day?: string) => void
}
export function Operator({
  turns,
  setTurns,
  db,
  today,
  entries,
  model,
  blocked,
  direct,
  enable,
  undo,
  apply,
  back,
  close,
  open,
}: Props) {
  const [menu, showMenu] = useState(false),
    [sending, echo] = useState('')
  const [text, write] = useState(''),
    [folder, select] = useState(''),
    [vault, remember] = useState<Reply['vault']>(),
    [contextInfo, describeContext] = useState(''),
    [ready, loaded] = useState(false),
    [content, allow] = useState(false),
    [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [steps, trace] = useState<string[]>([]),
    [proposal, stage] = useState<Proposal>(),
    [last, saved] = useState<{ where: string; day?: string }>()
  const vaultRead = !!vault?.enabled && !folder
  const stop = useRef(false),
    end = useRef<HTMLDivElement>(null),
    active = useRef(false)
  useEffect(() => {
    let mounted = true
    stop.current = false
    void action('operator', { op: 'resume' }).then((r) => {
      if (mounted) {
        remember(r.vault)
        loaded(true)
      }
    })
    return () => {
      mounted = false
      stop.current = true
      void action('operator', { op: 'forget' })
    }
  }, [])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [turns, error, steps, busy, proposal, sending])
  async function log(next: Turn[]) {
    setTurns(next.slice(-60).map((t) => ({ q: t.q.slice(0, 6000), a: t.a.slice(0, 8000) })))
  }
  const progress = (s: string) => trace((prev) => [...prev, s].slice(-30))
  async function perform(f: () => Promise<void>) {
    if (active.current || busy) return
    active.current = true
    stop.current = false
    wait(true)
    warn('')
    try {
      await f()
    } catch (e) {
      warn(
        e instanceof Error && e.message.length < 320 && !/json|schema|\{|формат|по схеме/iu.test(e.message)
          ? e.message
          : 'Не получилось обработать сообщение. Попробуй отправить ещё раз.',
      )
    } finally {
      echo('')
      active.current = false
      wait(false)
    }
  }
  async function commit(p: Proposal, history: Turn[]) {
    stage(undefined)
    if (p.publish) {
      if (stop.current) return
      await p.publish()
      undo.current = null
      saved(p.where === 'Память' ? undefined : { where: p.where })
      await log([
        ...history,
        {
          q: '',
          a:
            p.where === 'Память'
              ? 'Запись проверена в Obsidian · Ассистент/Память.md.'
              : 'Вариант сохранён в Obsidian · Привычки/Варианты.md. Цикл не запускался.',
        },
      ])
      trace([])
      return
    }
    await p.beforeSave?.()
    if (stop.current) throw Error('Остановлено до записи.')
    progress('Записываю и сверяю данные…')
    let op: Undo | null = null
    const ok = apply(
      (d) => {
        const changed = p.update(d)
        op = p.ticket ? null : inverse(d, changed, 'Агент · ' + p.where)
        return changed
      },
      { ticket: p.ticket },
    )
    if (!ok) {
      await log([...history, { q: '', a: 'Проверка записи не прошла. Изменения профиля не применены.' }])
      throw Error('Файл или профиль изменился. Попроси пересобрать план.')
    }
    undo.current = op
    saved({ where: p.where, day: p.course || p.day })
    await log([
      ...history,
      {
        q: '',
        a:
          'Сохранено и проверено в Forma. ' +
          (p.course
            ? p.summary.split('\n').find((l) => l.startsWith('План · ')) || 'Маршрут обновлён.'
            : p.summary),
      },
    ])
    trace([])
  }
  async function submit() {
    const q = text.trim()
    if (!q || blocked || busy || !ready) return
    showMenu(false)
    if (proposal && /^(да|подтверждаю|примени|сохрани|давай|согласен)[.!]?$/iu.test(q)) {
      write('')
      return perform(() => commit(proposal, [...turns, { q, a: '' }]))
    }
    if (proposal && /^(нет|отмена|отмени|отклони|не надо)[.!]?$/iu.test(q)) {
      write('')
      stage(undefined)
      return perform(() => log([...turns, { q, a: 'Проект отклонён. Ничего не сохранено.' }]))
    }
    if (
      !proposal &&
      /(?:как (?:мне )?подтвердить|покажи (?:прошлый |предыдущий )?(?:маршрут|план из чата))/iu.test(q)
    ) {
      const previous = recoverPlan(db, turns)
      if (previous)
        return perform(async () => {
          write('')
          stage(previous)
          await log([
            ...turns,
            { q, a: 'Нашёл план в предыдущем ответе. Проверь порядок занятий перед сохранением.' },
          ])
        })
    }
    if (!model) return warn('Для чата подключи ChatGPT в настройках. В меню доступны инструменты без ИИ.')
    await perform(async () => {
      trace([])
      stage(undefined)
      echo(q)
      saved(undefined)
      let context: Reply['context']
      describeContext('')
      if (vaultRead) {
        const r = await action('operator', { op: 'context', q })
        if (stop.current) return
        context = r.context
        describeContext(
          context
            ? [
                context.facts.length ? 'Память: ' + context.facts.length : '',
                ...context.notes.map((n) => 'Источник: ' + n.name + (n.truncated ? ' (фрагмент)' : '')),
                ...context.unavailable.map((name) => 'Недоступно: ' + name),
              ]
                .filter(Boolean)
                .join(' · ')
            : 'Память недоступна · отвечаю без неё',
        )
      }
      const result = await operate({
        context,
        q,
        state: db,
        entries,
        today,
        model,
        folder: !!folder || vaultRead,
        vaultRead,
        content,
        history: turns,
        call: action,
        progress,
        cancelled: () => stop.current,
      })
      if (stop.current) return
      write('')
      const p = result.proposal
      if (p && direct && p.auto) {
        await commit(p, [...turns, { q, a: 'План проверен.' }])
        return
      }
      await log([...turns, { q, a: result.text }])
      stage(p)
    })
  }
  async function access(op: 'connect' | 'disconnect' | 'resume') {
    const r = await action('operator', { op, key: vault?.key })
    remember(r.vault)
    describeContext('')
    select('')
    allow(false)
    stage(undefined)
    if (r.error) throw Error(r.error)
  }
  async function changeVault() {
    await perform(async () => {
      const disconnect = vault?.enabled
      await access(disconnect ? 'disconnect' : 'connect')
      if (disconnect) {
        await log([])
        saved(undefined)
        trace([])
      }
      showMenu(false)
    })
  }
  async function changeFolder() {
    await perform(async () => {
      if (folder) await access('resume')
      else {
        const r = await action('operator', { op: 'pick' })
        if (r.error) throw Error(r.error)
        if (!r.value) return
        select(r.value)
      }
      showMenu(false)
      stage(undefined)
      allow(false)
    })
  }
  function toggle(v: boolean) {
    enable(v)
    localStorage.setItem('assistant.execute.v1', v ? 'on' : 'off')
  }
  const latest = steps.at(-1)
  const vaultControl = vault && !folder && (
    <div className="vault-pair">
      <small>
        {vault.enabled ? 'Подключено' : 'Найдено'} · {vault.name} · исходники только для чтения
      </small>
      {vault.enabled && (
        <small>
          Память: Ассистент/Память.md. Сохранённые факты и фрагменты источников по теме доступны ИИ. Новые
          записи — только с подтверждением.
        </small>
      )}
      {!vault.enabled && (
        <small>
          ИИ получает названия и фрагменты заметок и PDF, а также записи из памяти ассистента по теме.
          Запомнить доступ на этом Mac?
        </small>
      )}
      <button className="outline" disabled={busy} onClick={changeVault}>
        {vault.enabled ? 'Отключить Obsidian и очистить чат' : 'Подключить Obsidian'}
      </button>
    </div>
  )
  return (
    <Modal
      title="Ассистент"
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="forma-assistant operator">
        <div className="bot-log">
          {!turns.length && !busy && <div className="chat-empty">Чем помочь?</div>}
          {!turns.length &&
            !busy &&
            !menu &&
            !folder &&
            (vaultRead ? (
              <small className="vault-pair">
                {vault?.memories === -1
                  ? 'Память недоступна'
                  : vault?.memories
                    ? 'Obsidian · память по теме подключена'
                    : 'Obsidian подключён · назови папку или заметку'}
              </small>
            ) : (
              vaultControl
            ))}
          <Conversation
            turns={
              proposal?.personal
                ? turns.map((t, i) =>
                    i === turns.length - 1 ? { ...t, a: t.a.replace(proposal.summary, '').trim() } : t,
                  )
                : turns
            }
          />
          {sending && <div className="prompt">{sending}</div>}
          {busy && latest && <small role="status">{latest}</small>}
          {!busy && contextInfo && <small className="assistant-context">{contextInfo}</small>}
          {proposal && (
            <div className="bot-panel">
              <strong>
                {proposal.personal
                  ? 'Подтвердить запись?'
                  : proposal.course
                    ? 'Применить маршрут?'
                    : 'Сохранить изменения?'}
              </strong>
              {proposal.personal && <div className="assistant-preview">{proposal.summary}</div>}
              {proposal.course && (
                <details>
                  <summary>
                    {proposal.summary.split('\n').find((l) => l.startsWith('План · ')) ||
                      'Маршрут из диалога'}{' '}
                    · показать уроки
                  </summary>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{proposal.summary}</div>
                </details>
              )}
              <small>
                Можно ответить «да» или написать, что изменить.
                {proposal.ticket && !proposal.personal
                  ? ' Привязки к урокам не поддерживают быструю отмену.'
                  : ''}
              </small>
              <div className="row">
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => perform(() => commit(proposal, turns))}
                >
                  Применить
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    perform(async () => {
                      stage(undefined)
                      trace([])
                      await log([...turns, { q: '', a: 'Проект отклонён. Ничего не сохранено.' }])
                    })
                  }
                >
                  Отклонить
                </button>
              </div>
            </div>
          )}
          {last && (
            <div className="row">
              <button disabled={busy} className="link" onClick={() => open(last.where, last.day)}>
                Открыть · {last.where}
              </button>
              {undo.current && (
                <button
                  disabled={busy}
                  className="link"
                  onClick={() =>
                    perform(async () => {
                      if (!undo.current || !apply(undo.current.restore)) throw Error('Не удалось отменить.')
                      undo.current = null
                      saved(undefined)
                      await log([
                        ...turns,
                        { q: 'Отмени последнее действие', a: 'Последний пакет изменений отменён.' },
                      ])
                    })
                  }
                >
                  Отменить последнее действие
                </button>
              )}
            </div>
          )}
          {error && <div role="alert">{error}</div>}
          <div ref={end} />
        </div>
        <div className="bot-input">
          {menu && (
            <div className="chat-options bot-panel">
              {vaultControl}
              <div className="row">
                <button disabled={busy} className="outline" onClick={changeFolder}>
                  <FolderOpen />
                  {folder
                    ? `Отключить · ${folder}`
                    : vaultRead
                      ? 'Разовая папка для импорта'
                      : 'Выбрать папку Obsidian'}
                </button>
                <button className="link" disabled={busy} onClick={back}>
                  Инструменты без ИИ
                </button>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() =>
                    perform(async () => {
                      showMenu(false)
                      stage(undefined)
                      saved(undefined)
                      trace([])
                      write('')
                      allow(false)
                      select('')
                      await log([])
                      await access('resume')
                    })
                  }
                >
                  Очистить диалог
                </button>
              </div>
              <label className="row">
                <input
                  type="checkbox"
                  checked={direct}
                  disabled={busy}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Выполнять однозначные команды сразу
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={content}
                  onChange={(e) => {
                    allow(e.target.checked)
                    stage(undefined)
                  }}
                />
                {vaultRead
                  ? 'Разрешить ИИ читать также условия практики в этом сеансе'
                  : 'Разрешить ИИ читать фрагменты файлов и условия практики в этом сеансе'}
              </label>
              <small>
                После закрытия чат не сохраняется. ИИ получает текущий диалог, названия предметов и
                необходимые сведения из плана, ДЗ, расписания и имена файлов. Номера задач сверяются локально.
              </small>
            </div>
          )}
          <div className="row">
            <button
              type="button"
              className="icon"
              aria-label="Меню чата"
              aria-expanded={menu}
              title="Настройки и доступ к файлам"
              onClick={() => showMenu(!menu)}
            >
              <Ellipsis />
            </button>
            <textarea
              rows={2}
              autoFocus
              className="flex"
              aria-label="Сообщение ассистенту"
              placeholder={busy ? 'Отвечаю…' : 'Напиши сообщение…'}
              maxLength={6000}
              disabled={busy}
              value={sending ? '' : text}
              onFocus={() => showMenu(false)}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void submit()
                }
              }}
            />
            {busy ? (
              <button
                onClick={() => {
                  stop.current = true
                  progress('Останавливаю после текущего запроса…')
                }}
              >
                Стоп
              </button>
            ) : (
              <button
                aria-label="Отправить ассистенту"
                className="primary"
                disabled={!text.trim() || blocked || !ready}
                onClick={submit}
              >
                <ArrowUp />
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}

const Conversation = memo(function Conversation({ turns }: { turns: Turn[] }) {
  return (
    <>
      {' '}
      {turns.map((t, i) => (
        <div className="operator-turn" key={i}>
          {t.q && <div className="prompt">{t.q}</div>}
          <div className="reply">
            <Rich text={t.a} links={false} />
          </div>
        </div>
      ))}
    </>
  )
})
