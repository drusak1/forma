import { useEffect, useRef, useState } from 'react'
import { action, type Reply } from './platform.ts'
import { local } from './domain.ts'
import { addMorning, type Edit, type DiaryDay } from './journal.ts'
import { ouraBrief, ouraLines } from '../desktop/oura-lines.mjs'

export function useOura(enabled: boolean, apply: Edit) {
  const [state, set] = useState<Reply['oura']>(),
    [error, warn] = useState(''),
    [pending, wait] = useState('')
  const active = useRef(''),
    revision = useRef(0),
    last = useRef(0),
    finished = useRef(''),
    connected = useRef(false)
  async function request(op: string, options = {}) {
    if (!enabled || (active.current && !['disconnect', 'cancel'].includes(op))) return
    const ticket = ++revision.current
    active.current = op
    wait(op)
    warn('')
    try {
      const result = await action('oura', { op, ...options })
      if (ticket !== revision.current) return
      if (result.oura) {
        set(result.oura)
        connected.current = result.oura.connected
      }
      finished.current = result.finished || ''
      if (result.error) warn(result.error)
      const morning = result.morning
      if (morning && morning.day === local(Date.now())) {
        if (!apply((d) => addMorning(d, morning.day, morning.data)))
          warn('Не удалось сохранить сводку. Обнови данные ещё раз.')
      }
    } finally {
      if (ticket === revision.current) {
        active.current = ''
        wait('')
      }
    }
  }
  useEffect(() => {
    if (!enabled) return
    let live = true
    const check = () => {
      if (
        !live ||
        active.current ||
        !connected.current ||
        document.hidden ||
        Date.now() - last.current < 60000 ||
        finished.current === local(Date.now())
      )
        return
      last.current = Date.now()
      void request('auto')
    }
    void request('status').then(check)
    const id = window.setInterval(check, 60000)
    window.addEventListener('focus', check)
    window.addEventListener('keydown', check)
    window.addEventListener('pointerdown', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      live = false
      revision.current++
      active.current = ''
      window.clearInterval(id)
      window.removeEventListener('focus', check)
      window.removeEventListener('keydown', check)
      window.removeEventListener('pointerdown', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [enabled])
  return { state, error, pending, request }
}
export type OuraControl = ReturnType<typeof useOura>
function Sync({ control }: { control: OuraControl }) {
  const { state, error, pending, request } = control
  return (
    <div className="row">
      <button type="button" className="link" disabled={!!pending} onClick={() => request('sync')}>
        {pending ? 'Обновляю…' : 'Обновить Oura'}
      </button>
      <small role="status">
        {error ||
          state?.problem ||
          (state?.last
            ? 'Последние данные: ' + new Date(state.last).toLocaleString('ru-RU')
            : 'Ожидаю данные кольца')}
      </small>
    </div>
  )
}
export function OuraSettings({ control, folder }: { control: OuraControl; folder: boolean }) {
  const { state, pending, error, request } = control

  const [copy, setCopy] = useState('Скопировать')
  if (!state) return <p role="status">{error || 'Проверяю подключение…'}</p>
  if (state.connected)
    return (
      <>
        <div className="profile-block">
          <h3>Oura подключена к дневнику</h3>
          <p>
            С 04:00 при открытии или работе в Forma автоматически записываются сон, восстановление и
            активность за вчера.
          </p>
          <div className="row">
            <button className="primary" disabled={!!pending} onClick={() => request('sync')}>
              {pending ? 'Обновляю…' : 'Обновить Oura'}
            </button>
            <small role="status">
              {state.last
                ? 'Последние данные: ' + new Date(state.last).toLocaleString('ru-RU')
                : 'Ожидаю данные кольца'}
            </small>
          </div>
          {(error || state.problem) && <div role="alert">{error || state.problem}</div>}
        </div>
        <div className="profile-block info-panel">
          <h3>Где посмотреть сводку</h3>
          <p>
            Дневник → День → Oura. Если ночь ещё не появилась, открой Oura на телефоне. Затем нажми «Обновить
            Oura» или подожди 15 минут.
          </p>
        </div>
        <small>
          Данные хранятся в профиле и его копиях{folder ? ', в том числе в Obsidian' : ''}. Расшифровка
          формируется на Mac без отправки показателей в ИИ.
        </small>
        <div className="profile-end">
          <button
            type="button"
            className="link danger"
            onClick={() => {
              if (
                confirm(
                  'Отключить Oura на этом Mac? Уже записанные сводки останутся в дневнике. Для повторного входа понадобятся ключи.',
                )
              )
                request('disconnect')
            }}
          >
            Отключить Oura на этом Mac
          </button>
        </div>
      </>
    )
  if (pending === 'connect')
    return (
      <div className="profile-block">
        <h3>Подтверди доступ в браузере</h3>
        <p>Разреши доступ к ежедневным сводкам (Daily) и вернись в Forma.</p>
        <button className="outline" onClick={() => request('cancel')}>
          Отменить подключение
        </button>
      </div>
    )
  return (
    <>
      {error && <div role="alert">{error}</div>}
      <div className="profile-block">
        <h3>1. Зарегистрируй приложение в Oura</h3>
        <p>
          Добавь этот адрес в Redirect URIs и выбери только доступ Daily. Если у тебя уже есть ключи, переходи
          к шагу 2.
        </p>
        <label>
          Redirect URI
          <input readOnly value={state.callback} onFocus={(e) => e.target.select()} />
        </label>
        <div className="row">
          <button
            className="outline"
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(state.callback)
                setCopy('Адрес скопирован')
              } catch {
                setCopy('Выдели адрес и нажми ⌘C')
              }
            }}
          >
            {copy}
          </button>
          <button
            className="link"
            type="button"
            onClick={() => action('link', 'https://cloud.ouraring.com/oauth/applications')}
          >
            Мои приложения Oura ↗
          </button>
        </div>
      </div>
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          e.currentTarget.reset()
          void request('connect', {
            id: String(f.get('id')),
            secret: String(f.get('secret')),
            consent: f.has('consent'),
          })
        }}
      >
        <h3>2. Введи ключи из Oura</h3>
        <div className="profile-keys">
          <label>
            Oura Client ID
            <input name="id" autoComplete="off" required maxLength={512} disabled={!!pending} />
          </label>
          <label>
            Oura Client Secret
            <input
              name="secret"
              type="password"
              autoComplete="new-password"
              required
              maxLength={512}
              disabled={!!pending}
            />
          </label>
        </div>
        <small>Ключи хранятся зашифрованными на этом Mac. Не отправляй их в чат.</small>
        <label className="row profile-check">
          <input type="checkbox" name="consent" required disabled={!!pending} />
          <span>
            Автоматически записывать сон, восстановление и вчерашнюю активность в дневник
            {folder ? ', включая Obsidian и синхронизацию через Git' : ''}.
            <small>Сводка входит в профиль и его копии. В ИИ она не отправляется.</small>
          </span>
        </label>
        <div className="row">
          <button className="primary" disabled={!!pending}>
            Войти через Oura
          </button>
          <small>Подтверди доступ в браузере</small>
        </div>
      </form>
    </>
  )
}
export function OuraDay({
  day,
  days,
  entry,
  control,
  today,
}: {
  day: string
  days: Record<string, DiaryDay>
  entry: DiaryDay
  control: OuraControl
  today: boolean
}) {
  const r = entry.oura,
    connected = today && control.state?.connected
  if (!r && !connected) return null
  return (
    <div className="jr-habit">
      <b>Oura · утренняя сводка</b>
      {r && (
        <>
          <p className="oura-brief">{ouraBrief(r, day, days)}</p>
          <details className="oura-details">
            <summary>Подробнее · цифры и пояснения</summary>
            <div>
              {ouraLines(r).map((text, i) => (
                <span key={i}>{text}</span>
              ))}
              {(r.sleepScore != null || r.activity != null || r.readiness != null) && (
                <small>
                  Оценки Oura из 100: от 85 — отлично, 70–84 — хорошо, 60–69 — средне, ниже 60 — стоит
                  обратить внимание.
                </small>
              )}
              {r.readiness != null && (
                <small>
                  Готовность — оценка восстановления по данным кольца. Она не заменяет твою оценку энергии.
                </small>
              )}
              {r.sleepScore != null && (
                <small>
                  Оценка сна учитывает не только длительность, но и то, насколько спокойно ты спал.
                </small>
              )}
              {(r.deep != null || r.rem != null) && (
                <small>
                  Глубокий сон важен для физического восстановления. REM — фаза быстрого сна, связанная с
                  обработкой эмоций и запоминанием.
                </small>
              )}
              {r.efficiency != null && (
                <small>Эффективность — какая часть времени в постели прошла во сне.</small>
              )}
              {r.hrv != null && (
                <small>
                  HRV показывает, насколько меняются промежутки между ударами сердца. Сравнивай со своими
                  обычными значениями, а не с чужими.
                </small>
              )}
              {r.pulse != null && (
                <small>
                  Минимальный пульс — самая низкая частота сердцебиения за ночь, не средняя за день.
                </small>
              )}
              {r.temperature != null && (
                <small>
                  Температура — на сколько кожа ночью была теплее или холоднее твоего обычного уровня. Это не
                  показание термометра.
                </small>
              )}
              {r.activity != null && (
                <small>
                  Оценка активности учитывает движение и отдых, а не только количество шагов. Она относится к
                  предыдущему дню.
                </small>
              )}
              {r.calories != null && (
                <small>
                  Активные калории — оценка расхода на движение, а не всех затрат энергии за день.
                </small>
              )}
            </div>
          </details>
        </>
      )}
      {r?.sleep && entry.sleep !== undefined && (
        <small>Для статистики использован сон, введённый вручную.</small>
      )}
      {connected && (
        <>
          {!r?.sleep && (
            <small>Ночь ещё не получена. Открой Oura на телефоне, чтобы синхронизировать кольцо.</small>
          )}
          <Sync control={control} />
        </>
      )}
    </div>
  )
}
