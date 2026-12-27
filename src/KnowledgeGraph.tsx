import { useMemo, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Network, Plus } from 'lucide-react'
import {
  knowledgeMap,
  practiceDraft,
  kinds,
  states,
  type Vertex,
  type Edge,
  type StudyMap,
} from '../desktop/knowledge-map.mjs'
import type { State } from './domain.ts'
import type { Edit } from './journal.ts'
import { results } from './learning.ts'
import { canonical } from './knowledge.ts'
import { action } from './platform.ts'
import { Modal } from './ui.tsx'
import './knowledge-graph.css'

const other = (e: Edge, id: string) => (e.from === id ? e.to : e.from)
const countErrors = (n: Vertex) => n.attempts.filter((a) => a.error && !a.fixed).length
const active = (n: Vertex) => n.kind === 'skill' || n.kind === 'concept'
function reason(e: Edge, n: Vertex) {
  if (e.type === 'manual') return 'Твоя связь · ' + e.why
  if (e.type === 'plan') return e.from === n.id ? 'Дальше по плану' : 'Раньше по плану'
  if (e.type === 'suggested') return 'Возможная связь · ' + e.why
  return e.why
}
function LinkForm({ map, n, apply, close }: { map: StudyMap; n: Vertex; apply: Edit; close: () => void }) {
  const [query, search] = useState(''),
    [target, pick] = useState(''),
    [why, write] = useState(''),
    [error, warn] = useState('')
  const linked = new Set(
    map.near
      .get(n.id)!
      .filter((e) => e.type === 'manual')
      .map((e) => other(e, n.id)),
  )
  const options = [...map.nodes.values()].filter(
    (v) =>
      v.id !== n.id &&
      v.kind !== 'subject' &&
      !linked.has(v.id) &&
      canonical(v.title).includes(canonical(query)),
  )
  return (
    <Modal title="Новая связь" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!options.some((v) => v.id === target) || !why.trim()) return
          const ok = apply((d) => ({
            ...d,
            journal: {
              ...d.journal,
              connections: [...(d.journal?.connections || []), { from: n.id, to: target, why: why.trim() }],
            },
          }))
          if (ok) close()
          else warn('Не удалось сохранить связь.')
        }}
      >
        <b>{n.title}</b>
        <label>
          Найти по названию
          <input
            value={query}
            onChange={(e) => {
              search(e.target.value)
              pick('')
            }}
          />
        </label>
        <label>
          Связать с
          <select aria-label="Связать с" required value={target} onChange={(e) => pick(e.target.value)}>
            <option value="">Выбери узел</option>
            {options.map((v) => (
              <option key={v.id} value={v.id}>
                {map.nodes.get('subject:' + v.subject)?.title} · {kinds[v.kind]} · {v.title}{' '}
                {v.kind === 'lesson' ? v.date : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Как они связаны?
          <input
            maxLength={220}
            value={why}
            onChange={(e) => write(e.target.value)}
            placeholder="Например: использую при решении таких задач"
          />
        </label>
        {error && <small role="alert">{error}</small>}
        <button disabled={!target || !why.trim()} className="primary">
          Сохранить связь
        </button>
      </form>
    </Modal>
  )
}
function ExportMap({ all, roots, subject }: { all: Vertex[]; roots: Vertex[]; subject?: string }) {
  const [choice, choose] = useState(''),
    [scopes, update] = useState<string[]>()
  const enabled = scopes?.includes(choice)
  const [shown, show] = useState(false),
    [busy, wait] = useState(false),
    [report, set] = useState('')
  return (
    <>
      <button
        className="outline"
        onClick={() => {
          choose(subject || '')
          update(undefined)
          void action('knowledge-export', { op: 'status' }).then((r) => update(r.mapScopes))
          show(true)
          set('')
        }}
      >
        В Obsidian
      </button>
      {shown && (
        <Modal
          title="Карта для Obsidian"
          close={() => {
            if (!busy) show(false)
          }}
        >
          <div className="stack">
            <label>
              Состав снимка{' '}
              <select
                aria-label="Состав снимка"
                disabled={busy}
                value={choice}
                onChange={(e) => {
                  choose(e.target.value)
                  set('')
                }}
              >
                <option value="">Все предметы</option>
                {roots.map((s) => (
                  <option key={s.id} value={s.subject}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {choice ? 'Отдельная карта предмета' : 'Все предметы'} ·{' '}
              {all.filter((n) => !choice || n.subject === choice).length} узлов. Создать или обновить снимок в
              «Знания/Граф» рабочей папки?
            </p>
            <small>
              Canvas и связанные заметки: темы, уроки, понятия, навыки, ошибки и повторения. Без переписки,
              дневника и личных планов. Файлы могут синхронизироваться через Git.
            </small>
            <small>
              Ручные правки и старые файлы не удаляются. Автообновление действует только для выбранной карты
              на этом Mac.
            </small>
            {scopes && (
              <div className="row">
                <b>Автообновление: {enabled ? 'включено' : 'выключено'}</b>
                <button
                  className="link"
                  disabled={busy}
                  onClick={async () => {
                    wait(true)
                    const result = await action('knowledge-export', {
                      op: 'configure',
                      subject: choice,
                      enabled: !enabled,
                    })
                    if (result.mapScopes) update(result.mapScopes)
                    set(result.error || result.value || 'Не удалось изменить настройку.')
                    wait(false)
                  }}
                >
                  {enabled ? 'Выключить' : 'Сохранить и обновлять автоматически'}
                </button>
              </div>
            )}
            {report && <p role="status">{report}</p>}
            <div className="row">
              <button
                className="primary"
                disabled={busy}
                onClick={async () => {
                  wait(true)
                  try {
                    const r = await action('knowledge-export', { subject: choice || undefined })
                    set(r.error || r.value || 'Не удалось создать снимок.')
                  } finally {
                    wait(false)
                  }
                }}
              >
                {busy ? 'Сохраняю…' : 'Сохранить снимок'}
              </button>
              <button className="link" disabled={busy} onClick={() => show(false)}>
                Закрыть окно
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
export function KnowledgeGraph({
  db,
  apply,
  today,
  open,
  folder,
  practice,
}: {
  db: State
  apply: Edit
  today: string
  open: (id: string) => void
  folder: boolean
  practice?: (owner: string, draft: string, step?: string) => void
}) {
  const map = useMemo(() => knowledgeMap(db), [db]),
    all = [...map.nodes.values()],
    roots = all.filter((x) => x.kind === 'subject')
  const [history, push] = useState<{ id: string; query: string; filter: string; page: number }[]>([]),
    [selected, select] = useState(''),
    [query, search] = useState(''),
    [filter, limit] = useState(''),
    [page, turn] = useState(0),
    [link, create] = useState(false)
  const n = map.nodes.get(selected),
    root = n && map.nodes.get('subject:' + n.subject),
    overview = !n || n.kind === 'subject'
  function reset() {
    turn(0)
    search('')
    limit('')
    create(false)
  }
  function go(id: string) {
    push(id ? [...history.slice(-39), { id: selected, query, filter, page }] : [])
    select(id)
    reset()
  }
  const scope = n
    ? all.filter((x) => x.subject === n.subject && x.kind !== 'subject')
    : all.filter((x) => x.kind !== 'subject')
  const connections = n ? map.near.get(n.id)!.filter((e) => e.type !== 'group') : []
  const rel = (v: Vertex) =>
    connections.find((e) => e.type === 'manual' && other(e, n!.id) === v.id) ||
    connections.find((e) => other(e, n!.id) === v.id)
  const find = !!query.trim() || !!filter
  const pool = find
    ? scope.filter(
        (v) =>
          (!filter || (filter === 'error' ? v.kind === 'skill' && countErrors(v) > 0 : filter === v.kind)) &&
          canonical([v.title, v.section, v.definition, ...v.attempts.map((a) => a.error)].join(' ')).includes(
            canonical(query),
          ),
      )
    : !n
      ? roots
      : overview
        ? scope
        : [...new Set(connections.map((e) => other(e, n.id)))].map((id) => map.nodes.get(id)!)
  const rank = (v: Vertex) => ({ concept: 0, skill: 1, lesson: 2, topic: 3, subject: 4 })[v.kind]
  if (overview || find) pool.sort((a, b) => rank(a) - rank(b))
  else pool.sort((a, b) => Number(rel(b)?.type === 'manual') - Number(rel(a)?.type === 'manual'))
  const offset = Math.min(page, Math.max(0, Math.ceil(pool.length / 8) - 1)),
    visible = pool.slice(offset * 8, offset * 8 + 8)
  const items = visible.map((v, i) => {
    const a = (2 * Math.PI * i) / visible.length - Math.PI / 2
    return { v, x: 50 + 35 * Math.cos(a), y: 50 + 38 * Math.sin(a) }
  })
  const coords = new Map(items.map((p) => [p.v.id, p]))
  const lines = map.edges.filter((e) => e.type !== 'group' && coords.has(e.from) && coords.has(e.to))
  const title = n?.title || 'Все предметы'
  return (
    <section className="km stack">
      <div className="km-tools">
        <input
          type="search"
          aria-label="Поиск по графу"
          placeholder="Понятие, тема или ошибка"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            turn(0)
          }}
        />
        <select
          aria-label="Предмет графа"
          value={n?.subject || ''}
          onChange={(e) => go(e.target.value ? 'subject:' + e.target.value : '')}
        >
          <option value="">Все предметы</option>
          {roots.map((v) => (
            <option key={v.id} value={v.subject}>
              {v.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Показывать на графе"
          value={filter}
          onChange={(e) => {
            limit(e.target.value)
            turn(0)
          }}
        >
          {Object.entries({
            '': 'Все узлы',
            concept: 'Понятия',
            skill: 'Навыки',
            error: 'С ошибками',
            lesson: 'Уроки',
            topic: 'Темы плана',
          }).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
        {folder && !!all.length && <ExportMap all={all} roots={roots} subject={n?.subject} />}
      </div>
      <div className="km-panel">
        <div className="km-plot">
          <div className="row km-bar">
            {(n || find) && (
              <button
                className="link"
                onClick={() => {
                  const old = history.at(-1)
                  if (find || !old) reset()
                  else {
                    push(history.slice(0, -1))
                    select(old.id)
                    search(old.query)
                    limit(old.filter)
                    turn(old.page)
                  }
                }}
              >
                <ArrowLeft />
                Назад
              </button>
            )}
            <small className="flex">
              {find ? 'Найдено' : n && !overview ? 'Рядом' : 'На карте'} · {pool.length}
            </small>
            {pool.length > 8 && (
              <>
                <button
                  className="icon"
                  aria-label="Предыдущие узлы"
                  disabled={!offset}
                  onClick={() => turn(offset - 1)}
                >
                  <ChevronLeft />
                </button>
                <small>
                  {offset + 1} / {Math.ceil(pool.length / 8)}
                </small>
                <button
                  className="icon"
                  aria-label="Следующие узлы"
                  disabled={(offset + 1) * 8 >= pool.length}
                  onClick={() => turn(offset + 1)}
                >
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
          {!visible.length ? (
            <div className="km-empty">
              {find
                ? 'Нет совпадений'
                : !n
                  ? 'Здесь появятся твои предметы.'
                  : overview
                    ? 'Пока нет уроков, тем или понятий.'
                    : 'Пока нет связей. Можно добавить свою.'}
            </div>
          ) : (
            <div className="km-orbit">
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {!find &&
                  items.map(({ v, x, y }) => (
                    <line key={v.id} x1={50} y1={50} x2={x} y2={y} data-type={rel(v)?.type} />
                  ))}
                {lines.map((e) => {
                  const a = coords.get(e.from)!,
                    b = coords.get(e.to)!
                  return (
                    <line
                      key={e.from + e.to + e.type}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      data-type={e.type}
                    />
                  )
                })}
              </svg>
              <div className="km-hub" title={title}>
                <Network />
                <span>{find ? 'Результаты' : title}</span>
              </div>
              {items.map(({ v, x, y }) => (
                <button
                  key={v.id}
                  className="km-node"
                  style={{ left: x + '%', top: y + '%' }}
                  data-state={v.state}
                  title={[v.title, states[v.state], n && !find && !overview ? reason(rel(v)!, n) : ''].join(
                    ' · ',
                  )}
                  onClick={() => go(v.id)}
                >
                  <small>
                    <i />
                    {kinds[v.kind]}
                  </small>
                  <span>{v.title}</span>
                </button>
              ))}
            </div>
          )}
          <div className="km-key">
            {Object.entries(states).map(([key, name]) => (
              <span key={key} data-state={key}>
                <i />
                {name}
              </span>
            ))}
          </div>
        </div>
        <div className="km-info" key={(n?.id || '') + offset + find}>
          <small>
            {find ? 'Поиск' : n ? `${kinds[n.kind]}${!overview ? ' · ' + root?.title : ''}` : 'Обзор'}
          </small>
          <h2>{find ? 'Результаты' : title}</h2>
          {overview && !find && (
            <>
              <div className="km-totals">
                {[
                  ['Понятия', 'concept'],
                  ['Навыки', 'skill'],
                  ['Уроки', 'lesson'],
                  ['Темы', 'topic'],
                ].map(([label, key]) => (
                  <button
                    key={key}
                    onClick={() => {
                      limit(key)
                      turn(0)
                    }}
                  >
                    <b>{scope.filter((x) => x.kind === key).length}</b>
                    {label}
                  </button>
                ))}
              </div>
              <small>
                Выбери узел, чтобы увидеть его связи. Тема в плане ещё не означает, что ты её освоил.
              </small>
              {scope.some((v) => v.kind === 'skill' && countErrors(v)) && (
                <button
                  className="link"
                  onClick={() => {
                    limit('error')
                    turn(0)
                  }}
                >
                  Навыки с ошибками →
                </button>
              )}
            </>
          )}
          {n && !overview && !find && (
            <>
              <div data-state={n.state}>
                <i />
                {states[n.state]}
              </div>
              {n.section && <small>{n.section}</small>}
              {n.definition && <p>{n.definition}</p>}
              {n.origin && (
                <small>
                  {n.origin.source} · «{n.origin.quote}»
                </small>
              )}
              {n.chat && (
                <>
                  <button className="outline" onClick={() => open(n.chat!)}>
                    Открыть урок · {n.date}
                  </button>
                  {n.summary && <p>{n.summary}</p>}
                </>
              )}
              {!!n.attempts.length && (
                <>
                  <b>
                    Самостоятельно: {n.attempts.filter((a) => a.result === 3).length} из {n.attempts.length}
                  </b>
                  <details open={!!countErrors(n)}>
                    <summary>Попытки · ошибок: {countErrors(n)}</summary>
                    {n.attempts.map((a) => (
                      <div key={a.id} className="km-row">
                        <small>
                          {a.date} · {results[a.result]}
                        </small>
                        {a.task}
                        {a.error && (
                          <p>
                            {a.fixed ? 'Исправлено' : 'Ошибка'}: {a.error}
                          </p>
                        )}
                        <button className="link" onClick={() => open(a.chat)}>
                          К попытке
                        </button>
                      </div>
                    ))}
                  </details>
                </>
              )}
              {n.rating && (
                <small>
                  Вспоминание · {['не вспомнил', 'с опорой', 'сам'][n.rating.score]} · {n.rating.date}.{' '}
                  {n.rating.next <= today ? 'Срок наступил' : 'Следующий срок'}: {n.rating.next}
                </small>
              )}
              {(active(n) || n.step) && (
                <button
                  className="outline"
                  disabled={!practice}
                  onClick={() => practice?.(n.subject, practiceDraft(map, n), n.step)}
                >
                  Начать практику
                </button>
              )}
              <button className="link" onClick={() => create(true)}>
                <Plus />
                Связать с…
              </button>
              {link && <LinkForm n={n} map={map} apply={apply} close={() => create(false)} />}
            </>
          )}
          {visible.length > 0 && (
            <b>{find ? 'Совпадения' : !n ? 'Предметы' : overview ? 'На карте' : 'Связи'}</b>
          )}
          {visible.map((v) => {
            const e = n && !overview && !find ? rel(v) : undefined
            return (
              <div className="km-row" key={v.id}>
                <button className="link" onClick={() => go(v.id)}>
                  {v.title}
                </button>
                <small>
                  {e
                    ? reason(e, n!)
                    : v.kind === 'subject'
                      ? `${v.attempts.length} попыток`
                      : `${kinds[v.kind]} · ${map.nodes.get('subject:' + v.subject)?.title}`}
                </small>
              </div>
            )
          })}
          {n &&
            !find &&
            connections
              .filter((e) => e.type === 'manual')
              .map((e) => (
                <div className="km-row" key={e.from + e.to}>
                  <small>
                    {map.nodes.get(other(e, n.id))?.title} · {e.why}
                  </small>
                  <button
                    className="link"
                    onClick={() => {
                      if (confirm('Убрать только эту связь?'))
                        apply((d) => ({
                          ...d,
                          journal: {
                            ...d.journal,
                            connections: d.journal?.connections?.filter(
                              (l) => l.from !== e.from || l.to !== e.to,
                            ),
                          },
                        }))
                    }}
                  >
                    Убрать связь
                  </button>
                </div>
              ))}
        </div>
      </div>
      <details>
        <summary>Как читать граф</summary>
        <small>
          Пунктир — предположение, фиолетовая линия — твоя связь. Между темами показан порядок плана. Ошибка
          остаётся красной до исправления. Для зелёного нужны как минимум две самостоятельные попытки, включая
          последнюю. Цвет описывает практику, а не владение темой. Навыки не становятся понятиями без
          подтверждения. Новая практика открывает урок с черновиком, без отправки. В него могут попасть
          названия задач и добавленные тобой связи с навыками или понятиями этого же предмета.
        </small>
      </details>
    </section>
  )
}
