const { lessonFormat } = require('./lesson-format.cjs')
const { randomUUID, randomBytes, createHash } = require('node:crypto')
const http = require('node:http')
const issuer = 'https://auth.openai.com',
  resource = 'https://api.openai.com/v1',
  scope = 'chatgpt.tokens.use.direct'
const nonce = () => randomBytes(32).toString('base64url')
async function request(url, opts = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect: 'error', ...opts })
  if (!response.ok) throw Error(`HTTP ${response.status}`)
  return response
}
async function grant(form) {
  const r = await request(issuer + '/api/accounts/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ ...form, resource }),
  })
  return r.json()
}
function generatorModel(catalog) {
  const sol = catalog
    .filter(
      (m) =>
        /^gpt-\d+(?:\.\d+)?-sol$/i.test(m.slug) &&
        (!m.supported_reasoning_levels?.length ||
          m.supported_reasoning_levels.some((x) => (x.effort || x) === 'medium')),
    )
    .sort((a, b) => b.slug.localeCompare(a.slug, 'en', { numeric: true }))[0]
  return sol ? { slug: sol.slug, name: sol.display_name || sol.slug, effort: 'medium' } : undefined
}
async function textStream(stream, heartbeat = () => {}, usage) {
  let carry = '',
    answer = ''
  function read(line) {
    if (!line.startsWith('data:')) return
    const json = line.slice(5).trim()
    if (!json || json === '[DONE]') return
    const event = JSON.parse(json)
    if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') answer += event.delta
    if (event.type === 'response.failed' || event.type === 'error') throw Error('inference')
    if (event.type === 'response.incomplete')
      throw Error(
        event.response?.incomplete_details?.reason === 'max_output_tokens' ? 'too-long' : 'incomplete',
      )
    if (event.type === 'response.completed') {
      const final = event.response?.output
        ?.flatMap((m) => m.content || [])
        .filter((c) => c.type === 'output_text')
        .map((c) => c.text)
        .join('')
      if (!final && !answer) throw Error('incomplete')
      const raw = event.response?.usage
      const valid = (n) => Number.isSafeInteger(n) && n >= 0
      if (valid(raw?.input_tokens) && valid(raw?.output_tokens)) {
        const cached = raw.input_tokens_details?.cached_tokens
        usage?.({
          input: raw.input_tokens,
          output: raw.output_tokens,
          ...(valid(cached) && cached <= raw.input_tokens ? { cached } : {}),
        })
      }
      return final || answer
    }
  }
  for await (const part of stream.pipeThrough(new TextDecoderStream())) {
    const lines = (carry + part).split('\n')
    carry = lines.pop()
    for (const line of lines) {
      const output = read(line)
      if (output) return output
    }
    heartbeat(answer.length)
  }
  const output = read(carry)
  if (output) return output
  throw Error('incomplete')
}
async function inference(headers, data, generator, controller, progress, usage) {
  const special = !data.routed && ['lesson', 'wrapup'].includes(data.purpose)
  const body = {
    input: data.messages,
    model: special && generator ? generator.slug : data.model,
    stream: true,
    store: false,
  }
  if (data.routed && data.effort) body.reasoning = { effort: data.effort }
  if (special && generator) body.reasoning = { effort: generator.effort }
  if (data.purpose === 'stick')
    body.text = {
      format: {
        type: 'json_schema',
        name: 'stick',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            score: { type: ['integer', 'null'], enum: [0, 1, 2, null] },
          },
          required: ['text', 'score'],
          additionalProperties: false,
        },
      },
    }
  if (data.purpose === 'lesson') body.text = { format: lessonFormat }
  if (data.purpose === 'plan' && ['planner', 'review'].includes(data.operatorFormat))
    body.text = { format: require('./operator-format.cjs')[data.operatorFormat] }
  let timer,
    expired = false,
    lastUpdate = 0
  const heartbeat = (size) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      expired = true
      controller.abort()
    }, 120000)
    if (size && Date.now() - lastUpdate > 400) {
      lastUpdate = Date.now()
      progress?.(size)
    }
  }
  const limit = AbortSignal.timeout(600000)
  const signal = AbortSignal.any([controller.signal, limit])
  let retried = false
  async function generate() {
    heartbeat(0)
    const r = await fetch(resource + '/responses', {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(body),
      signal,
    })
    if (!r.ok) {
      // A single retry before receiving any stream. Never replay a partial answer or a cancellation.
      if (!retried && [502, 503].includes(r.status) && !signal.aborted) {
        retried = true
        await r.body?.cancel()
        await new Promise((resolve) => setTimeout(resolve, 900))
        if (signal.aborted) throw Error('cancelled')
        return generate()
      }
      if (body.text && [400, 422].includes(r.status)) {
        const e = (await r.json().catch(() => ({})))?.error
        // Only retry a rejected format option, never a streamed or chargeable completion.
        if (
          /^(?:text(?:\.format)?|response_format)(?:\.|$)/.test(e?.param || '') ||
          /json_schema|text\.format|structured outputs/i.test(e?.message || '')
        ) {
          delete body.text
          return generate()
        }
      }
      throw Error('HTTP ' + r.status)
    }
    return textStream(r.body, heartbeat, usage)
  }
  try {
    return await generate()
  } catch (e) {
    if (expired || limit.aborted) throw Error('timeout')
    if (controller.signal.aborted) throw Error('cancelled')
    throw e
  } finally {
    clearTimeout(timer)
  }
}
function provider(db, { safeStorage, shell, progress }) {
  let auth,
    generator,
    controller,
    observer,
    busy = false,
    models = []
  const save = (t) =>
    db.set('grant', t ? safeStorage.encryptString(JSON.stringify(t)).toString('base64') : null)
  const load = () => {
    const v = db.get('grant')
    return v ? JSON.parse(safeStorage.decryptString(Buffer.from(v, 'base64'))) : null
  }
  function persist(client, t, prev) {
    if (!t.access_token || !(t.scope ?? prev?.scope ?? '').split(' ').includes(scope) || !(t.expires_in > 0))
      throw Error('scope')
    save({ ...prev, ...t, client, until: Date.now() + 1000 * t.expires_in })
  }
  async function login() {
    if (!safeStorage.isEncryptionAvailable()) throw Error('storage')
    const host = db.get('host') || 'urn:uuid:' + randomUUID()
    db.set('host', host)
    const verifier = nonce(),
      state = nonce(),
      oidc = nonce(),
      registered = db.get('client')
    let redirect_uri
    const credentials = await new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1')
        const p = url.searchParams
        if (
          req.method !== 'GET' ||
          url.pathname !== '/auth/callback' ||
          p.get('state') !== state ||
          req.headers.host !== new URL(redirect_uri).host
        ) {
          res.writeHead(400)
          res.end()
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('Вернитесь в Forma, чтобы проверить результат входа.')
        const code = p.get('code'),
          client = p.get('client_id') || registered?.id
        if (
          !code ||
          p.has('error') ||
          !client ||
          client === 'dynamic_agent_client' ||
          (registered && registered.id !== client)
        )
          finish(Error('denied'))
        else finish(null, { client, code })
      })
      function finish(err, value) {
        clearTimeout(timer)
        auth = null
        srv.close()
        srv.closeAllConnections()
        if (err) reject(err)
        else resolve(value)
      }
      const timer = setTimeout(() => finish(Error('timeout')), 180000)
      auth = () => finish(Error('cancelled'))
      srv.on('error', finish)
      srv.listen(0, '127.0.0.1', () => {
        redirect_uri = `http://127.0.0.1:${srv.address().port}/auth/callback`
        const p = new URLSearchParams({
          client_id: registered?.id || 'dynamic_agent_client',
          ext_agent_host_id: host,
          response_type: 'code',
          redirect_uri,
          scope: `openid profile email offline_access resource.invoke ${scope}`,
          resource,
          state,
          nonce: oidc,
          code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        })
        if (!registered) p.set('agent_name_hint', 'Forma')
        shell.openExternal(`${issuer}/api/accounts/authorize?${p}`).catch(finish)
      })
    })
    const { client, code } = credentials,
      t = await grant({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri,
        client_id: client,
      })
    const { jwtVerify, createRemoteJWKSet } = await import('jose')
    const { payload } = await jwtVerify(
      t.id_token,
      createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json')),
      { audience: client, issuer, requiredClaims: ['sub', 'exp', 'nonce'], algorithms: ['RS256'] },
    )
    if (payload.nonce !== oidc || (registered && registered.sub !== payload.sub)) throw Error('identity')
    db.set('client', { id: client, sub: payload.sub })
    persist(client, t)
  }
  async function logout() {
    const t = load()
    let revoked = false
    if (t?.refresh_token)
      for (let attempt = 0; attempt < 2; attempt++)
        try {
          const discovery = await (await request(issuer + '/.well-known/openid-configuration')).json()
          const url = new URL(discovery.revocation_endpoint)
          if (url.origin !== issuer) break
          await request(url, {
            method: 'POST',
            body: new URLSearchParams({
              token: t.refresh_token,
              token_type_hint: 'refresh_token',
              client_id: t.client,
            }),
          })
          revoked = true
          break
        } catch {
          await new Promise((r) => setTimeout(r, 500))
        }
    save(null)
    models = []
    generator = undefined
    return { revoked }
  }
  async function measured(headers, data, signal, onProgress) {
    const started = performance.now()
    let tokens
    const answer = await inference(headers, data, generator, signal, onProgress, (t) => {
      tokens = t
    })
    const special = !data.routed && ['lesson', 'wrapup'].includes(data.purpose) && generator
    return {
      answer,
      usage: {
        model: special ? generator.slug : data.model,
        effort: special ? generator.effort : data.routed ? data.effort : undefined,
        ms: Math.round(performance.now() - started),
        tokens,
      },
    }
  }
  async function run(task, data) {
    if (task === 'cancel-observer') {
      observer?.abort()
      return {}
    }
    if (task === 'logout') observer?.abort()
    // Observe independently of the foreground controller. Never refresh a token concurrently.
    if (task === 'ask' && data?.purpose === 'observe') {
      if (observer) return { error: 'Анализ уже выполняется.' }
      const token = load()
      if (!token || !models.some((x) => x.slug === data.model) || !Array.isArray(data.messages))
        return { error: 'Проверь подключение ChatGPT.' }
      if (token.until < Date.now() + 60000) {
        if (busy) return { error: 'Обнови подключение и повтори анализ.' }
        const refresh = await run('models')
        if (!refresh.models) return { error: 'Проверь подключение ChatGPT.' }
      }
      observer = new AbortController()
      try {
        const headers = { Authorization: `Bearer ${load().access_token}`, 'Content-Type': 'application/json' }
        return await measured(headers, data, observer)
      } catch {
        return { error: 'Не удалось разобрать практику. Повтори анализ.' }
      } finally {
        observer = null
      }
    }
    if (task === 'cancel') {
      auth?.()
      controller?.abort()
      return {}
    }
    if (task === 'status') return { connected: !!db.get('grant') }
    if (busy) return { error: 'Дождитесь предыдущего запроса.' }
    busy = true
    try {
      if (task === 'logout') return await logout()
      if (task === 'login') await login()
      let t = load()
      if (!t) throw Error('login')
      if (t.until < Date.now() + 60000) {
        const response = await grant({
          grant_type: 'refresh_token',
          client_id: t.client,
          refresh_token: t.refresh_token,
        })
        persist(t.client, response, t)
        t = load()
      }
      const headers = { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' }
      if (task === 'models' || task === 'login') {
        const catalog = await (await request(resource + '/models', { headers })).json()
        generator = generatorModel(catalog.models.filter((m) => m.visibility === 'list'))
        models = catalog.models
          .filter((x) => x.visibility === 'list')
          .map(({ slug, display_name, supported_reasoning_levels }) => {
            const levels = (supported_reasoning_levels || [])
              .map((x) => x.effort || x)
              .filter((x) => typeof x === 'string' && /^[a-z0-9_-]{1,24}$/.test(x))
            return { slug, name: display_name, ...(levels.length ? { levels } : {}) }
          })
        return { models, generator, connected: true }
      }
      if (task !== 'ask' || !models.some((x) => x.slug === data.model) || !Array.isArray(data.messages))
        throw Error('model')
      controller = new AbortController()
      return await measured(headers, data, controller, progress)
    } catch (err) {
      const detail = {
        timeout: 'OpenAI не успел завершить ответ. Проверь соединение или выбери меньший фрагмент.',
        cancelled: 'Генерация остановлена.',
        incomplete: 'Поток ответа прерван до завершения.',
        'too-long': 'Модель исчерпала лимит ответа. Выбери меньший фрагмент.',
        inference: 'OpenAI сообщил об ошибке генерации.',
      }[err.message]
      if (detail) return { error: detail, connected: !!db.get('grant') }
      const status = /^HTTP (\d+)$/.exec(err.message)?.[1]
      return {
        error:
          status === '429'
            ? 'Достигнут лимит ChatGPT. Попробуйте позже.'
            : err.message === 'scope'
              ? 'Подписка не разрешила запросы. Проверьте согласие на использование плана.'
              : `Запрос ChatGPT не завершён${status ? ' (' + status + ')' : ''}. Проверьте вход и подключение.`,
        connected: !!db.get('grant'),
      }
    } finally {
      controller = null
      busy = false
    }
  }
  return run
}
module.exports = { provider, textStream, generatorModel, inference }
