// Oura V2: the native process owns the short-lived callback and all credentials.
const http = require('node:http')
const { randomBytes, createHash } = require('node:crypto')
const { z } = require('zod')
const callback = 'http://localhost:49173/oura/callback'
const base = 'https://api.ouraring.com'
const hash = (v) => createHash('sha256').update(v).digest('base64url')
const local = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const previous = (t) => {
  const d = new Date(t)
  d.setDate(d.getDate() - 1)
  return local(d)
}
const score = z.int().min(0).max(100),
  seconds = z.int().min(0).max(86400)
const report = z.strictObject({
  sleep: seconds.positive().optional(),
  deep: seconds.optional(),
  rem: seconds.optional(),
  sleepScore: score.optional(),
  readiness: score.optional(),
  efficiency: score.optional(),
  hrv: z.number().min(0).max(1000).optional(),
  pulse: z.number().positive().max(300).optional(),
  temperature: z.number().min(-20).max(20).optional(),
  activityDay: z.iso.date().optional(),
  activity: score.optional(),
  steps: z.int().nonnegative().max(1000000).optional(),
  calories: z.int().nonnegative().max(100000).optional(),
})
const fields = {
  daily_sleep: 'day,score',
  sleep:
    'day,type,total_sleep_duration,deep_sleep_duration,rem_sleep_duration,lowest_heart_rate,average_hrv,efficiency',
  daily_readiness: 'day,score,temperature_deviation',
  daily_activity: 'day,score,steps,active_calories',
}
function summary(rows, day, yesterday) {
  const result = {}
  function put(k, v) {
    const field = report.shape[k]
    if (v != null && field.safeParse(v).success) result[k] = v
  }
  const today = (k) => rows[k]?.find((r) => r?.day === day)
  put('sleepScore', today('daily_sleep')?.score)
  const night = rows.sleep
    ?.filter(
      (r) =>
        r?.day === day &&
        r.type === 'long_sleep' &&
        seconds.positive().safeParse(r.total_sleep_duration).success,
    )
    .sort((a, b) => b.total_sleep_duration - a.total_sleep_duration)[0]
  if (night) {
    put('sleep', night.total_sleep_duration)
    put('deep', night.deep_sleep_duration)
    put('rem', night.rem_sleep_duration)
    put('pulse', night.lowest_heart_rate)
    put('hrv', night.average_hrv)
    put('efficiency', night.efficiency)
  }
  const ready = today('daily_readiness')
  put('readiness', ready?.score)
  put('temperature', ready?.temperature_deviation)
  const active = rows.daily_activity?.find((r) => r?.day === yesterday)
  if (active) {
    put('activity', active.score)
    put('steps', active.steps)
    put('calories', active.active_calories)
    if (result.activity != null || result.steps != null || result.calories != null)
      result.activityDay = yesterday
  }
  return report.parse(result)
}
function complete(r, day) {
  return (
    !!r?.sleep &&
    r.sleepScore != null &&
    r.readiness != null &&
    r.activityDay === day &&
    r.steps != null &&
    r.activity != null &&
    r.calories != null
  )
}
function authorize(client, shell, signal) {
  const state = randomBytes(32).toString('base64url'),
    verifier = randomBytes(48).toString('base64url')
  const url = new URL('https://cloud.ouraring.com/oauth/authorize')
  url.search = new URLSearchParams({
    client_id: client,
    response_type: 'code',
    redirect_uri: callback,
    scope: 'daily',
    state,
    code_challenge: hash(verifier),
    code_challenge_method: 'S256',
  }).toString()
  return new Promise((resolve, reject) => {
    let finished = false
    const abort = () => finish('cancel')
    const target = new URL(callback)
    function receive(req, res) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Connection', 'close')
      let u
      try {
        u = new URL(req.url, callback)
      } catch {}
      if (
        finished ||
        req.method !== 'GET' ||
        req.headers.host !== target.host ||
        u?.origin !== target.origin ||
        u.pathname !== target.pathname ||
        u.searchParams.get('state') !== state
      ) {
        res.writeHead(400)
        res.end('Invalid request')
        return
      }
      const code = u.searchParams.get('code'),
        scope = u.searchParams.get('scope')
      res.end('Вернись в Forma и проверь подключение. Вкладку можно закрыть.')
      if (!code || u.searchParams.has('error') || (scope && !scope.split(/\s+/).includes('daily')))
        finish('denied')
      else finish(null, { code, verifier })
    }
    // Oura accepts HTTP only for the literal localhost. Browsers may resolve it to either loopback.
    const hosts = ['127.0.0.1', '::1']
    const servers = hosts.map(() => http.createServer(receive))
    const timeout = setTimeout(() => finish('timeout'), 180000)
    function finish(error, result) {
      if (finished) return
      finished = true
      clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      for (const server of servers) {
        server.close()
        server.closeIdleConnections()
      }
      if (error) reject(Error(error))
      else resolve(result)
    }
    signal.addEventListener('abort', abort, { once: true })
    let remaining = servers.length
    function ready() {
      if (!finished && --remaining === 0) shell.openExternal(url.href).catch(() => finish('browser'))
    }
    servers.forEach((server, i) => {
      server.on('error', (e) => {
        if (hosts[i] === '::1' && ['EAFNOSUPPORT', 'EADDRNOTAVAIL'].includes(e.code)) ready()
        else finish('port')
      })
      server.listen({ port: Number(target.port), host: hosts[i] }, () => {
        if (finished) server.close()
        else ready()
      })
    })
  })
}
const messages = {
  port: 'Локальный порт 49173 занят. Закрой другое окно подключения.',
  cancel: 'Подключение отменено.',
  timeout: 'Время входа истекло.',
  denied: 'Нужен доступ Oura к ежедневным сводкам (daily).',
  storage: 'Недоступно защищённое хранилище macOS.',
  auth: 'Проверь Client ID, Client Secret и адрес возврата. Для истёкшего доступа подключи Oura заново.',
  scope: 'Oura не разрешила чтение. Проверь доступ daily и подписку Oura.',
  rate: 'Лимит Oura. Повторим позже.',
  changed: 'Профиль изменился. Открой настройки заново.',
  offline: 'Не удалось получить данные Oura. Повторим позже.',
}
function oura(
  db,
  { safeStorage, shell, fetcher = fetch, login = authorize, now = Date.now, allowed = () => true },
) {
  const key = () => 'oura:v1:' + hash(db.get('workspace') === 'folder' ? String(db.get('folder')) : 'local')
  let busy = null
  const valid = (job) => {
    if (job !== busy || job.ac.signal.aborted || !allowed() || job.key !== key()) throw Error('changed')
  }
  async function request(job, url, opts) {
    valid(job)
    const result = await fetcher(url, {
      ...opts,
      headers: { 'User-Agent': 'Forma/0.9.0', ...opts.headers },
      signal: AbortSignal.any([job.ac.signal, AbortSignal.timeout(18000)]),
      redirect: 'error',
    })
    valid(job)
    if (!result.ok)
      throw Error({ 400: 'auth', 401: 'auth', 403: 'scope', 429: 'rate' }[result.status] || 'offline')
    const body = await result.json()
    valid(job)
    return body
  }
  function save(job, next) {
    valid(job)
    db.set(job.key, next)
  }
  async function exchange(job, auth, fields) {
    const r = await request(job, base + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: auth.id, client_secret: auth.secret, ...fields }).toString(),
    })
    if (!r.access_token || !r.refresh_token || !(Number(r.expires_in) > 0)) throw Error('auth')
    const next = {
      id: auth.id,
      secret: auth.secret,
      access: r.access_token,
      refresh: r.refresh_token,
      until: now() + Number(r.expires_in) * 1000,
    }
    const sealed = safeStorage.encryptString(JSON.stringify(next)).toString('base64')
    save(job, { ...db.get(job.key), sealed, lastError: null, next: 0 })
    return next
  }
  const status = (k) => {
    const state = db.get(k)
    return {
      connected: !!state?.sealed,
      last: state?.last,
      next: state?.next,
      problem: messages[state?.lastError],
      callback,
      busy: !!busy,
    }
  }
  async function sync(job, day, yesterday) {
    const state = db.get(job.key)
    if (!safeStorage.isEncryptionAvailable()) throw Error('storage')
    let auth
    try {
      auth = JSON.parse(safeStorage.decryptString(Buffer.from(state.sealed, 'base64')))
    } catch {
      throw Error('storage')
    }
    const refresh = async () => {
      auth = await exchange(job, auth, { grant_type: 'refresh_token', refresh_token: auth.refresh })
    }
    let refreshed = false
    if (auth.until <= now() + 120000) {
      await refresh()
      refreshed = true
    }
    const rows = {}
    let problem
    for (const name of Object.keys(fields)) {
      const params = new URLSearchParams({ start_date: yesterday, end_date: day, fields: fields[name] })
      const load = () =>
        request(job, base + '/v2/usercollection/' + name + '?' + params, {
          headers: { Authorization: 'Bearer ' + auth.access },
        })
      try {
        rows[name] = []
        for (let i = 0; i < 4; i++) {
          let result
          try {
            result = await load()
          } catch (e) {
            if (e.message !== 'auth' || refreshed) throw e
            await refresh()
            refreshed = true
            result = await load()
          }
          if (!Array.isArray(result?.data)) throw Error('offline')
          rows[name].push(...result.data)
          if (!result.next_token) break
          params.set('next_token', result.next_token)
        }
      } catch (e) {
        problem = e.message
        if (problem !== 'scope') break
      }
    }
    valid(job)
    if (local(now()) !== day) throw Error('changed')
    const data = summary(rows, day, yesterday),
      any = Object.keys(data).length > 0
    const delay =
      problem === 'rate' ? 3600000 : problem === 'auth' || problem === 'scope' ? 6 * 3600000 : 15 * 60000
    save(job, {
      ...db.get(job.key),
      last: any ? now() : state.last,
      lastError: problem ? (messages[problem] ? problem : 'offline') : null,
      next: now() + delay,
      day,
    })
    return { oura: status(job.key), morning: any ? { day, data } : undefined }
  }
  // No network or decryption on completed days; recheck after an interrupted save.
  const done = (state, day, yesterday) =>
    state?.day === day &&
    !state.lastError &&
    complete(db.get('personal')?.journal?.days?.[day]?.oura, yesterday)
  async function run(data) {
    if (!allowed()) return { error: 'Только в личном профиле.' }
    const k = key(),
      op = data?.op,
      state = db.get(k),
      day = local(now()),
      yesterday = previous(now())
    if (op === 'status') return { oura: status(k) }
    if (op === 'disconnect' || op === 'cancel') {
      if (busy?.key === k) {
        busy.ac.abort()
        busy = null
      }
      if (op === 'disconnect') db.set(k, null)
      return { oura: status(k) }
    }
    if (busy || !['connect', 'sync', 'auto'].includes(op)) return { oura: status(k) }
    if (op !== 'connect') {
      if (!state?.sealed) return { oura: status(k) }
      if (
        op === 'auto' &&
        (new Date(now()).getHours() < 4 ||
          (state.day === day && (state.next > now() || done(state, day, yesterday))))
      )
        return { oura: status(k), finished: done(state, day, yesterday) ? day : undefined }
      if (state.lastError === 'rate' && state.next > now()) return { oura: status(k) }
    }
    const job = (busy = { key: k, ac: new AbortController() })
    let response
    try {
      if (op === 'connect') {
        const id = data.id?.trim(),
          secret = data.secret?.trim()
        if (
          !id ||
          !secret ||
          id.length > 512 ||
          secret.length > 512 ||
          data.consent !== true ||
          state?.sealed
        )
          throw Error('auth')
        if (!safeStorage.isEncryptionAvailable()) throw Error('storage')
        const { code, verifier } = await login(id, shell, job.ac.signal)
        valid(job)
        await exchange(
          job,
          { id, secret },
          { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: callback },
        )
      }
      response = await sync(job, day, yesterday)
    } catch (e) {
      const reason = messages[e.message] ? e.message : 'offline'
      if (busy === job && allowed() && key() === k && db.get(k)?.sealed)
        save(job, {
          ...db.get(k),
          day,
          lastError: reason,
          next:
            now() +
            (reason === 'rate' ? 3600000 : reason === 'auth' || reason === 'storage' ? 6 * 3600000 : 900000),
        })
      response = { error: messages[reason] }
    } finally {
      if (busy === job) busy = null
    }
    if (!allowed() || key() !== k || job.ac.signal.aborted) return { error: messages.changed }
    return { ...response, oura: status(k) }
  }
  return {
    run,
    stop() {
      busy?.ac.abort()
      busy = null
    },
  }
}
module.exports = { oura, report, summary, authorize, callback }
