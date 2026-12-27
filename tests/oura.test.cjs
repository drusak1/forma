const { test } = require('node:test'),
  a = require('node:assert/strict'),
  { createHash } = require('node:crypto')
const { oura, authorize, callback, summary, report } = require('../desktop/oura.cjs')
const day = '2027-01-01',
  yesterday = '2026-12-31',
  night = {
    type: 'long_sleep',
    total_sleep_duration: 28800,
    average_hrv: 41,
    lowest_heart_rate: 52,
    deep_sleep_duration: 3600,
    rem_sleep_duration: 4500,
    efficiency: 93,
    day,
  }
const rows = {
  daily_activity: [
    { day: yesterday, score: 72, steps: 0, active_calories: 15 },
    { day, steps: 99 },
  ],
  daily_sleep: [{ day, score: 80 }],
  sleep: [
    { ...night, day: yesterday, total_sleep_duration: 40000 },
    night,
    { ...night, total_sleep_duration: 12000 },
    { ...night, type: 'late_nap', total_sleep_duration: 33000 },
  ],
  daily_readiness: [{ day, score: 75, temperature_deviation: 0 }],
}
const result = {
  sleep: 28800,
  deep: 3600,
  rem: 4500,
  hrv: 41,
  pulse: 52,
  efficiency: 93,
  sleepScore: 80,
  readiness: 75,
  temperature: 0,
  steps: 0,
  activity: 72,
  calories: 15,
  activityDay: yesterday,
}
const connect = { op: 'connect', id: 'local-id', secret: 'test-only-secret', consent: true }
function mock() {
  const db = new Map([
      ['workspace', 'folder'],
      ['folder', 'A'],
    ]),
    m = { time: +new Date(2027, 0, 1, 8), requests: [], rotations: 0, data: { ...rows }, allowed: true }
  const deps = {
    allowed: () => m.allowed,
    now: () => m.time,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (t) => Buffer.from(t),
      decryptString: (b) => b.toString(),
    },
    login: async () => ({ code: 'local-code', verifier: 'verifier' }),
    fetcher: async (url, params) => {
      m.requests.push(url)
      const u = new URL(url)
      a.equal(u.origin, 'https://api.ouraring.com')
      a.equal(params.redirect, 'error')
      a.match(params.headers['User-Agent'], /^Forma\//)
      if (u.pathname === '/oauth/token') {
        const body = new URLSearchParams(params.body)
        a.equal(body.get('client_secret'), connect.secret)
        if (!m.rotations) {
          a.equal(body.get('code_verifier'), 'verifier')
          a.equal(body.get('redirect_uri'), callback)
        } else a.equal(body.get('refresh_token'), 'refresh-test-' + m.rotations)
        ++m.rotations
        return Response.json({
          access_token: 'access-test-' + m.rotations,
          refresh_token: 'refresh-test-' + m.rotations,
          expires_in: 3600,
        })
      }
      a.equal(params.headers.Authorization, 'Bearer access-test-' + m.rotations)
      a(!u.search.includes('secret'))
      a(u.searchParams.has('fields'))
      const key = u.pathname.split('/').pop()
      if (m.hook) return m.hook(key)
      return Response.json({ data: m.data[key] || [] })
    },
  }
  return { m, db, deps, ...oura(db, deps) }
}
test('Oura: missing values, nap, wrong day, invalid scores or private extras never become diary metrics', () => {
  a.deepEqual(summary(rows, day, yesterday), result)
  a.deepEqual(
    summary(
      {
        sleep: [{ ...night, type: 'rest' }],
        daily_sleep: [{ day, score: 101 }],
        daily_activity: [{ day: yesterday, steps: null }],
      },
      day,
      yesterday,
    ),
    {},
  )
  a(!report.safeParse({ ...result, access_token: 'no' }).success)
})
test('Oura: only with consent, isolated per vault, preserves single-use refresh token after restart', async () => {
  const { run, m, db, deps } = mock()
  a(!(await run({ op: 'auto' })).oura.connected)
  a((await run({ ...connect, consent: false })).error)
  a.equal(m.requests.length, 0)
  const first = await run(connect)
  a.deepEqual(first.morning, { day, data: result })
  a(!/access-test|refresh-test|local-id|test-only-secret/.test(JSON.stringify(first)))
  a.equal(m.requests.length, 5)
  db.set('personal', { journal: { days: { [day]: { oura: first.morning.data } } } })
  m.time += 7200000
  const again = oura(db, deps)
  a.equal((await again.run({ op: 'auto' })).finished, day)
  a.equal(m.requests.length, 5)
  db.set('folder', 'B')
  a.equal((await again.run({ op: 'auto' })).oura.connected, false)
  db.set('folder', 'A')
  await Promise.all([again.run({ op: 'sync' }), again.run({ op: 'sync' })])
  a.equal(m.rotations, 2)
  a.equal(m.requests.length, 10)
  m.allowed = false
  a((await again.run({ op: 'sync' })).error)
  m.allowed = true
  m.time = +new Date(2027, 0, 2, 2)
  await again.run({ op: 'auto' })
  a.equal(m.requests.length, 10)
  m.time = +new Date(2027, 0, 2, 7)
  await again.run({ op: 'auto' })
  a.equal(m.rotations, 3)
  a.equal(m.requests.length, 15)
  a(!(await again.run({ op: 'disconnect' })).oura.connected)
  await again.run({ op: 'auto' })
  a.equal(m.requests.length, 15)
})
test('Oura: delayed phone sync, partial data, automatic retry, rate limit and cancellation', async () => {
  const { run, m } = mock()
  m.data.sleep = []
  const partial = await run(connect)
  a.equal(partial.morning.data.sleep, undefined)
  a.equal(partial.morning.data.steps, 0)
  await run({ op: 'auto' })
  a.equal(m.requests.length, 5)
  m.time += 900001
  m.data.sleep = rows.sleep
  a.deepEqual((await run({ op: 'auto' })).morning.data, result)
  m.hook = () => new Response('', { status: 429 })
  a.match((await run({ op: 'sync' })).oura.problem, /Лимит/)
  await run({ op: 'sync' })
  a.equal(m.requests.length, 10)
  m.time += 3700000
  let resume
  const pending = new Promise((r) => (resume = r))
  m.hook = async () => {
    await pending
    return Response.json({ data: rows.daily_sleep })
  }
  const sync = run({ op: 'sync' })
  await new Promise((r) => setImmediate(r))
  await run({ op: 'disconnect' })
  resume()
  a(!(await sync).morning)
  a(!(await run({ op: 'status' })).oura.connected)
})
test('Oura: local browser callback verifies state, daily scope, code verifier and PKCE', async () => {
  a.equal(callback, 'http://localhost:49173/oura/callback')
  const probe = (family) =>
    new Promise((resolve, reject) => {
      require('node:http')
        .get(callback + '?code=x&state=no', { family, agent: false }, (res) => {
          res.resume()
          resolve(res.statusCode)
        })
        .on('error', reject)
    })
  let url, invalid, ipv4, ipv6
  const ac = new AbortController()
  let pending
  const shell = {
    openExternal: async (u) => {
      url = new URL(u)
      const state = url.searchParams.get('state')
      pending = (async () => {
        ipv4 = await probe(4)
        if (
          require('node:os').networkInterfaces &&
          Object.values(require('node:os').networkInterfaces())
            .flat()
            .some((i) => i.address === '::1')
        )
          ipv6 = await probe(6)
        invalid = await fetch(callback + '?code=x&state=no')
        await fetch(callback + '?code=example&scope=daily&state=' + state)
      })()
      await pending
    },
  }
  const v = await authorize('sample', shell, ac.signal)
  await pending
  a.equal(url.searchParams.get('redirect_uri'), callback)
  a.equal(ipv4, 400)
  if (ipv6 !== undefined) a.equal(ipv6, 400)
  a.equal(invalid.status, 400)
  a.equal(v.code, 'example')
  a.equal(url.searchParams.get('scope'), 'daily')
  a.equal(url.searchParams.get('code_challenge'), createHash('sha256').update(v.verifier).digest('base64url'))
  a(!url.search.includes(v.verifier))
  a(!url.search.includes('secret'))
})

test('Oura summary in Markdown matches the diary, no new section in days without data', () => {
  const { projections } = require('../desktop/journal.cjs'),
    { ouraBrief } = require('../desktop/oura-lines.mjs')
  const profile = {
    entries: [],
    subjects: [],
    due: [],
    journal: { days: { [day]: { oura: result, text: 'keep this' }, [yesterday]: { text: 'previous' } } },
  }
  const notes = projections(profile),
    md = notes.get(`Дневник/${day}.md`)
  a(md.includes(ouraBrief(result, day, profile.journal.days)))
  a(md.includes('keep this'))
  a(!notes.get(`Дневник/${yesterday}.md`).includes('Oura'))
  a.equal((md.match(/## Oura/g) || []).length, 1)
})
