const { test } = require('node:test')
const assert = require('node:assert/strict')
const { provider } = require('../desktop/openai.cjs')
const { store } = require('../desktop/storage.cjs')
const { createHash } = require('node:crypto')
// OAuth fixture: only the loopback redirect may reach the network.
for (const mode of ['success', 'nonce', 'scope', 'audience'])
  test(`ChatGPT fixture: ${mode}`, async (t) => {
    const { generateKeyPair, exportJWK, SignJWT } = await import('jose')
    const { publicKey, privateKey } = await generateKeyPair('RS256')
    const jwk = await exportJWK(publicKey)
    const network = globalThis.fetch
    const db = store(':memory:')
    t.after(() => {
      globalThis.fetch = network
      db.close()
    })
    let proof,
      request,
      refreshes = 0
    const issuer = 'https://auth.openai.com'
    const safeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (s) => Buffer.from(s),
      decryptString: (b) => b.toString(),
    }
    const shell = {
      openExternal: async (url) => {
        const start = new URL(url)
        assert.equal(start.origin, issuer)
        proof = start.searchParams
        assert.equal(proof.get('code_challenge_method'), 'S256')
        assert.equal(proof.get('client_id'), 'dynamic_agent_client')
        const cb = new URL(proof.get('redirect_uri'))
        assert.equal(cb.hostname, '127.0.0.1')
        cb.searchParams.set('state', 'incorrect')
        assert.equal((await network(cb)).status, 400)
        cb.searchParams.set('state', proof.get('state'))
        cb.searchParams.set('code', 'sample')
        cb.searchParams.set('client_id', 'test-client')
        await network(cb)
      },
    }
    globalThis.fetch = async (url, options) => {
      const u = new URL(url)
      assert.ok([issuer, 'https://api.openai.com'].includes(u.origin))
      if (u.pathname.endsWith('/jwks.json'))
        return Response.json({ keys: [{ ...jwk, kid: 'fixture', alg: 'RS256' }] })
      if (u.pathname.endsWith('/oauth/token')) {
        const p = options.body
        assert.equal(p.get('client_id'), 'test-client')
        if (p.get('grant_type') === 'refresh_token') {
          refreshes++
          return Response.json({ access_token: 'updated', expires_in: 3600 })
        }
        assert.equal(
          createHash('sha256').update(p.get('code_verifier')).digest('base64url'),
          proof.get('code_challenge'),
        )
        const id_token = await new SignJWT({ nonce: mode === 'nonce' ? 'bad' : proof.get('nonce') })
          .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
          .setAudience(mode === 'audience' ? 'wrong' : 'test-client')
          .setSubject('local-fixture')
          .setIssuer(issuer)
          .setExpirationTime('5m')
          .sign(privateKey)
        return Response.json({
          id_token,
          access_token: 'initial',
          refresh_token: 'r',
          expires_in: 5,
          scope: mode === 'scope' ? 'openid' : proof.get('scope'),
        })
      }
      if (u.pathname.endsWith('/models'))
        return Response.json({
          models: [{ slug: 'excluded' }, { visibility: 'list', slug: 'test', display_name: 'Test' }],
        })
      if (u.pathname.endsWith('/responses')) {
        request = JSON.parse(options.body)
        return new Response(
          'data: {"type":"response.output_text.delta","delta":"ответ"}\n\ndata: {"type":"response.completed"}\n\n',
        )
      }
      if (u.pathname.endsWith('/openid-configuration'))
        return Response.json({ revocation_endpoint: issuer + '/revoke' })
      if (u.pathname === '/revoke') return new Response('')
      throw Error('unexpected path')
    }
    const api = provider(db, { shell, safeStorage }),
      reply = await api('login')
    if (mode !== 'success') {
      assert.ok(reply.error)
      assert.equal(db.get('grant'), null)
      return
    }
    assert.deepEqual(reply.models, [{ slug: 'test', name: 'Test' }])
    assert.equal(refreshes, 1)
    const result = await api('ask', { model: 'test', messages: [{ role: 'user', content: 'привет' }] })
    assert.equal(result.answer, 'ответ')
    assert.equal(request.store, false)
    assert.equal(request.stream, true)
    assert.equal((await api('logout')).revoked, true)
    assert.equal(db.get('grant'), null)
  })

test('latest listed Sol medium only for lessons and wrap-ups, plain chat retains user model', async (t) => {
  const { inference, generatorModel } = require('../desktop/openai.cjs')
  const sol = generatorModel([
    { slug: 'gpt-6.3-astra' },
    { slug: 'gpt-6.1-sol' },
    { slug: 'gpt-6.2-sol', supported_reasoning_levels: [{ effort: 'medium' }] },
    { slug: 'gpt-6.3-sol', supported_reasoning_levels: ['low'] },
  ])
  assert.equal(sol.slug, 'gpt-6.2-sol')
  assert.equal(generatorModel([{ slug: 'gpt-6.3-astra' }]), undefined)
  const requests = []
  const network = globalThis.fetch
  t.after(() => (globalThis.fetch = network))
  globalThis.fetch = async (_, opt) => {
    requests.push(JSON.parse(opt.body))
    return new Response(
      'data: {"type":"response.completed","response":{"output":[{"content":[{"type":"output_text","text":"ok"}]}]}}',
    )
  }
  for (const purpose of ['lesson', 'wrapup', undefined])
    assert.equal(
      await inference({}, { model: 'gpt-6.3-astra', messages: [], purpose }, sol, new AbortController()),
      'ok',
    )
  assert.deepEqual(
    requests.map((r) => r.model),
    ['gpt-6.2-sol', 'gpt-6.2-sol', 'gpt-6.3-astra'],
  )
  assert.deepEqual(
    requests.map((r) => r.reasoning?.effort),
    ['medium', 'medium', undefined],
  )
  assert.equal(requests[0].text.format.strict, true)
  assert.equal(requests[1].text, undefined)
  assert.equal(requests[2].text, undefined)
})
test('fallback only on explicit unsupported schema; no automatic repeat for disconnected stream', async (t) => {
  const { inference } = require('../desktop/openai.cjs')
  const network = globalThis.fetch
  t.after(() => (globalThis.fetch = network))
  let calls = 0
  globalThis.fetch = async (_, opts) => {
    calls++
    if (calls === 1) return Response.json({ error: { param: 'text.format.type' } }, { status: 400 })
    assert.equal(JSON.parse(opts.body).text, undefined)
    return new Response('data: {"type":"response.output_text.delta","delta":"ok"}\n')
  }
  await assert.rejects(
    inference({}, { model: 'fallback', purpose: 'lesson', messages: [] }, undefined, new AbortController()),
    /incomplete/,
  )
  assert.equal(calls, 2)
})
test('planner and review use separate strict response formats', async (t) => {
  const network = globalThis.fetch
  t.after(() => (globalThis.fetch = network))
  const formats = []
  globalThis.fetch = async (_, opt) => {
    formats.push(JSON.parse(opt.body).text.format)
    return new Response(
      'data: {"type":"response.completed","response":{"output":[{"content":[{"type":"output_text","text":"ok"}]}]}}',
    )
  }
  const { inference } = require('../desktop/openai.cjs')
  for (const operatorFormat of ['planner', 'review'])
    await inference(
      {},
      { model: 'fake', messages: [], purpose: 'plan', operatorFormat },
      undefined,
      new AbortController(),
    )
  const a = require('node:assert/strict')
  a.deepEqual(
    formats.map((f) => f.name),
    ['forma_operator', 'forma_review'],
  )
  a(formats.every((f) => f.strict && f.schema.additionalProperties === false))
  a.deepEqual(formats[1].schema.required, ['ok', 'issue'])
})
