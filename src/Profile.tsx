import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ChevronRight,
  CircleDot,
  Cloud,
  GraduationCap,
  History,
  MessagesSquare,
  ArrowLeft,
  Check,
  ExternalLink,
} from 'lucide-react'
import { Modal } from './ui.tsx'
import { action, desktop, type Model } from './platform.ts'
import { BackupHistory, VaultProfile } from './VaultProfile.tsx'
import { OuraSettings, type OuraControl } from './Oura.tsx'
import { UsagePanel } from './UsagePanel.tsx'
import './profile.css'
const sections = {
  chat: { name: 'ChatGPT', icon: MessagesSquare, detail: 'Вход, выбор модели и расход токенов' },
  study: {
    name: 'Обучение',
    icon: GraduationCap,
    detail: 'Правила преподавателя, повторения и разбор практики',
  },
  vault: { name: 'Obsidian', icon: Cloud, detail: 'Рабочая папка и автосохранение' },
  oura: { name: 'Oura', icon: CircleDot, detail: 'Сон, восстановление и активность в дневнике' },
  copies: { name: 'Резервные копии', icon: History, detail: 'История версий и перенос на другой Mac' },
}
type Section = keyof typeof sections
export type ProfileView = Section | 'home'
export function Profile({
  initial,
  close,
  online,
  models,
  model,
  selectModel,
  ai,
  loading,
  analysing,
  timer,
  demo,
  toggle,
  error,
  fail,
  folder,
  oura,
  study,
}: {
  initial: ProfileView
  close: () => void
  online: boolean
  models: Model[]
  model: string
  selectModel: (v: string) => void
  ai: (task: string) => void
  loading: string
  analysing: boolean
  timer: boolean
  demo: boolean
  toggle: () => void
  error: string
  fail: (msg: string) => void
  folder: string
  oura: OuraControl
  study: ReactNode
}) {
  const personal = desktop && !demo
  const [view, setView] = useState<ProfileView>(personal ? initial : 'home')
  const [saved, note] = useState('')
  const body = useRef<HTMLDivElement>(null),
    from = useRef<Section | null>(null)
  const blocked = timer || !!loading || analysing
  function visit(v: ProfileView) {
    if (v === 'home' && view !== 'home') from.current = view
    note('')
    setView(v)
  }
  useLayoutEffect(() => {
    const el = body.current!
    el.scrollTop = 0
    if (view === 'home' && from.current)
      el.querySelector<HTMLButtonElement>(`[data-section="${from.current}"]`)?.focus()
    else el.focus({ preventScroll: true })
  }, [view])
  const badge = (section: Section) => {
    if (section === 'chat')
      return loading === 'login'
        ? 'Вход…'
        : loading === 'models'
          ? 'Загрузка…'
          : online && models.length && model
            ? 'Подключён'
            : online
              ? 'Выбрать модель'
              : 'Войти'
    if (section === 'vault') return folder ? 'Папка выбрана' : 'Подключить'
    if (section === 'oura')
      return oura.pending === 'connect'
        ? 'Вход…'
        : oura.error || oura.state?.problem
          ? 'Проверить'
          : !oura.state
            ? 'Проверка…'
            : oura.state.connected
              ? 'Подключено'
              : 'Подключить'
    return ''
  }
  const title = view === 'home' ? (demo ? 'Демо-профиль' : 'Мой профиль') : sections[view].name
  return (
    <Modal
      title={title}
      close={close}
      variant="profile"
      leading={
        view !== 'home' && (
          <button className="profile-back" onClick={() => visit('home')}>
            <ArrowLeft />
            Назад
          </button>
        )
      }
    >
      <div
        ref={body}
        className={'profile-body ' + (view === 'home' ? 'profile-home' : '')}
        tabIndex={-1}
        aria-label={title}
        role="region"
      >
        {error && <div role="alert">{error}</div>}
        {view === 'home' && (
          <>
            {demo && (
              <div className="profile-block">
                <h3>Ты смотришь пример</h3>
                <p>Здесь нет твоих личных данных. Подключения и копии доступны в основном профиле.</p>
                <button className="primary" onClick={toggle}>
                  Вернуться в личное пространство
                </button>
              </div>
            )}
            {!desktop && !demo && <p>Подключения и копии доступны в приложении для Mac.</p>}
            <div className="profile-menu">
              {(Object.keys(sections) as Section[])
                .filter((key) => personal || key === 'study')
                .map((key) => {
                  const { icon: Icon, name, detail } = sections[key],
                    status = badge(key)
                  return (
                    <button
                      key={key}
                      type="button"
                      data-section={key}
                      aria-label={name}
                      aria-describedby={'profile-hint-' + key}
                      onClick={() => visit(key)}
                    >
                      <span className="profile-symbol">
                        <Icon />
                      </span>
                      <span className="profile-label">
                        <b>{name}</b>
                        <small id={'profile-hint-' + key}>{detail}</small>
                      </span>
                      {status && (
                        <span
                          className={
                            'profile-badge ' +
                            (['Подключён', 'Папка выбрана', 'Подключено'].includes(status)
                              ? 'linked'
                              : status === 'Проверить'
                                ? 'warn'
                                : '')
                          }
                        >
                          {status}
                        </span>
                      )}
                      <ChevronRight className="profile-arrow" />
                    </button>
                  )
                })}
            </div>
            {!demo && (
              <div className="profile-demo">
                <small>Пример с отдельными данными</small>
                <button className="link" onClick={toggle}>
                  Открыть демо-профиль
                </button>
              </div>
            )}
          </>
        )}
        {view === 'chat' && (
          <>
            <div className="profile-block">
              <h3>{online ? 'ChatGPT подключён' : 'Подключить ChatGPT'}</h3>
              {!online && (
                <p>Войди через браузер, чтобы заниматься с преподавателем и общаться с ассистентом.</p>
              )}
              {!!models.length && (
                <label>
                  Модель чата
                  <select
                    value={model}
                    onChange={(e) => {
                      selectModel(e.target.value)
                      note('Модель сохранена')
                    }}
                  >
                    {!model && <option value="">Выбрать</option>}
                    {models.map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {saved && (
                <small role="status" className="profile-good">
                  <Check />
                  {saved}
                </small>
              )}
              {loading ? (
                <div className="row">
                  <span role="status">
                    {loading === 'login'
                      ? 'Заверши вход в браузере…'
                      : loading === 'models'
                        ? 'Получаю список моделей…'
                        : 'Запрос выполняется…'}
                  </span>
                  <button className="outline" onClick={() => action('cancel')}>
                    Отменить запрос
                  </button>
                </div>
              ) : (
                <div className="row">
                  <button className={online ? 'outline' : 'primary'} onClick={() => ai('login')}>
                    {online ? 'Войти заново' : 'Войти через ChatGPT'}
                  </button>
                  <button
                    className="link"
                    onClick={() => action('link', 'https://chatgpt.com/settings/usage')}
                  >
                    Лимиты ChatGPT <ExternalLink />
                  </button>
                </div>
              )}
            </div>
            <UsagePanel />
            <details>
              <summary>Что передаётся в OpenAI</summary>
              <p>
                На занятии отправляются твой вопрос, контекст предмета, итоги по теме или фрагменты переписки
                и выбранные материалы. При повторе с нуля не передаются конспект и история. Доступ к старым
                чатам на сайте ChatGPT не нужен.
              </p>
            </details>
            {online && !loading && (
              <div className="profile-end">
                <button
                  className="link danger"
                  onClick={() => {
                    if (confirm('Выйти из ChatGPT на этом Mac? Занятия и записи останутся.')) {
                      note('')
                      ai('logout')
                    }
                  }}
                >
                  Выйти из ChatGPT
                </button>
              </div>
            )}
          </>
        )}
        {view === 'study' && study}
        {view === 'oura' && <OuraSettings control={oura} folder={!!folder} />}
        {view === 'vault' && (
          <>
            {folder ? (
              <VaultProfile blocked={blocked} folder={folder} />
            ) : (
              <div className="profile-block">
                <h3>Профиль хранится на этом Mac</h3>
                <p>
                  Выбери рабочую папку в Obsidian, если хочешь автоматически сохранять туда профиль и заметки.
                </p>
              </div>
            )}
            <div className="profile-actions">
              <button
                className={folder ? 'outline' : 'primary'}
                disabled={blocked}
                onClick={async () => {
                  const r = await action('workspace', { op: 'change' })
                  if (r.error) fail(r.error)
                }}
              >
                {folder ? 'Сменить папку' : 'Подключить папку Obsidian'}
              </button>
              {blocked && (
                <small>Поставь таймер на паузу и дождись завершения запросов, чтобы сменить папку.</small>
              )}
              <button className="link" onClick={() => visit('copies')}>
                Резервные копии на Mac <ChevronRight />
              </button>
            </div>
          </>
        )}
        {view === 'copies' && <BackupHistory blocked={blocked} />}
      </div>
    </Modal>
  )
}
