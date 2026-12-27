const { test } = require('node:test'),
  a = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { knowledgeMap, status } = require('../desktop/knowledge-map.mjs'),
  { projections } = require('../desktop/knowledge-export.cjs'),
  { writeProjections } = require('../desktop/journal.cjs')
function fixture() {
  const chat = {
    id: 'c',
    title: 'Пример',
    subject: 's',
    stepId: 'x',
    date: '2026-01-01',
    outcome: 1,
    messages: [
      { role: 'user', content: 'PRIVATE_CHAT' },
      { role: 'user', content: 'Дай одну подсказку' },
    ],
    concepts: [{ term: 'PRIVATE_PROPOSAL' }],
  }
  const row = {
    skill: 'Окно',
    turn: 1,
    date: chat.date,
    chat: 'c',
    task: 'Задача А',
    error: 'Граница',
    result: 2,
  }
  return {
    subjects: [
      {
        id: 's',
        name: 'А',
        steps: [
          { id: 'x', title: 'X' },
          { id: 'y', title: 'Y', after: ['x', 'missing'] },
        ],
        note: 'PRIVATE_NOTE',
        attempts: [
          row,
          { ...row, turn: 2, skill: 'PRIVATE_HINT' },
          { ...row, chat: 'closed', skill: 'PRIVATE_ARCHIVED' },
          { ...row, chat: 'mock', skill: 'PRIVATE_MOCK' },
        ],
      },
      { id: 't', name: 'Б' },
      { id: 'u', name: 'PRIVATE_OTHER', archived: true },
    ],
    chats: [chat, { ...chat, id: 'closed', archived: true }, { ...chat, id: 'mock', interview: {} }],
    journal: {
      days: { today: { text: 'PRIVATE_DIARY', oura: { hrv: 87878 } } },
      cards: [
        { id: 'a', subject: 's', chat: 'c', term: 'Окно', definition: 'Определение' },
        { id: 'b', subject: 't', term: 'Окно', definition: 'Другое' },
      ],
      ratings: [{ key: 's:a', score: 1, date: '2026-02-01', next: '2026-02-03' }],
      connections: [
        { from: 'concept:s:a', to: 'concept:t:b', why: 'Общее название' },
        { from: 'unknown', to: 'concept:s:a', why: 'PRIVATE_GONE' },
      ],
    },
  }
}
test('knowledge map keeps evidence and unverified similarities distinct, scoped by subject', () => {
  const d = fixture(),
    before = structuredClone(d),
    m = knowledgeMap(d)
  a.deepEqual(d, before)
  a.equal(m.nodes.size, 8)
  a.equal(m.nodes.get('skill:s:окно').state, 'error')
  a.equal(m.nodes.get('concept:s:a').state, 'assisted')
  a.equal(m.nodes.get('concept:t:b').state, 'unseen')
  a.equal(m.nodes.get('topic:s:y').state, 'unseen')
  a.equal(m.edges.filter((e) => e.type === 'suggested').length, 1)
  a.equal(m.edges.filter((e) => e.type === 'plan').length, 1)
  a.equal(m.edges.filter((e) => e.type === 'manual').length, 1)
  a.doesNotMatch(JSON.stringify([[...m.nodes.values()], m.edges]), /PRIVATE|87878/)
})
test('neither a checked topic, one success nor a fixed mistake implies mastery', () => {
  const yes = { result: 3 },
    err = { result: 2, error: 'x' }
  a.equal(status([], true), 'learning')
  a.equal(status([yes]), 'learning')
  a.equal(status([yes, yes]), 'independent')
  a.equal(status([yes, yes, err]), 'error')
  a.equal(status([yes, yes, { ...err, fixed: true }]), 'independent')
  a.equal(status([{ result: 1 }, yes, yes]), 'assisted')
})
test('graph snapshot has linked Markdown & Canvas, portable names, no private text or overwritten edits', (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-map-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const d = fixture()
  d.journal.cards[0].term = 'Окно/../../[[x]]'
  const files = projections(d),
    draw = 'Знания/Граф/Карта знаний.canvas',
    body = [...files.values()].join('\n')
  a.doesNotMatch(body, /PRIVATE|87878|\.\.\/|\[\[x\]\]/)
  a.match(body, /\[\[.*\|Окно\]\]/)
  a.match(body, /Общее название/)
  a.equal(writeProjections(dir, files).written, files.size)
  a.deepEqual(writeProjections(dir, files), { conflicts: [], written: 0 })
  const canvas = path.join(dir, draw),
    graph = JSON.parse(fs.readFileSync(canvas, 'utf8')),
    ids = new Set(graph.nodes.map((n) => n.id))
  a.equal(ids.size, 8)
  a(graph.edges.every((e) => ids.has(e.fromNode) && ids.has(e.toNode)))
  d.journal.cards[0].definition = 'Новое'
  d.subjects[0].attempts[0].fixed = true
  a(writeProjections(dir, projections(d)).written >= 2)
  const md = path.join(dir, [...files.keys()][0])
  fs.appendFileSync(md, 'ручная правка')
  fs.writeFileSync(canvas, '{"nodes":[],"edges":[]}')
  a.equal(writeProjections(dir, files).conflicts.length, 2)
  a(fs.readFileSync(md, 'utf8').endsWith('ручная правка'))
  a.equal(fs.readFileSync(canvas, 'utf8'), '{"nodes":[],"edges":[]}')
})
test('graph export refuses symlink destinations', (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'forma-map-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'Знания'))
  fs.symlinkSync(dir, path.join(dir, 'Знания', 'Граф'))
  const files = projections(fixture())
  a.equal(writeProjections(dir, files).conflicts.length, files.size)
  a.deepEqual(
    fs.readdirSync(dir).map((s) => s.normalize()),
    ['Знания'],
  )
})
test('draft uses linked task names and same-subject manual terms, without answers, mistakes or other subjects', () => {
  const { practiceDraft } = require('../desktop/knowledge-map.mjs'),
    d = fixture()
  d.journal.cards[1].term = 'PRIVATE_CROSS_SUBJECT'
  d.journal.cards.push({ id: 'extra', subject: 's', term: 'Очередь', definition: 'PRIVATE_ANSWER' })
  d.journal.connections.push({ from: 'concept:s:a', to: 'concept:s:extra', why: 'PRIVATE_WHY' })
  const map = knowledgeMap(d),
    draft = practiceDraft(map, map.nodes.get('concept:s:a'))
  a.match(draft, /Задача А/)
  a.match(draft, /Очередь/)
  a.doesNotMatch(draft, /PRIVATE|Граница/)
})
test('canvas connects each plan component to its subject and scoped snapshots never overwrite the full graph', () => {
  const d = fixture()
  d.subjects[0].steps = Array.from({ length: 60 }, (_, i) => ({
    id: String(i),
    title: 'Topic ' + i,
    after: i % 20 ? [String(i - 1)] : [],
  }))
  const full = projections(d),
    one = projections(d, 's')
  a([...one.keys()].every((k) => !full.has(k)))
  const { nodes, edges } = JSON.parse([...one.values()].at(-1))
  const seen = new Set([nodes[0].id])
  for (const id of seen)
    for (const e of edges) {
      if (e.fromNode === id) seen.add(e.toNode)
      if (e.toNode === id) seen.add(e.fromNode)
    }
  a.equal(seen.size, nodes.length)
  a.equal(new Set(nodes.map((n) => [n.x, n.y].join(':'))).size, nodes.length)
  a(Math.max(...nodes.map((n) => n.y)) < 3500)
  a.throws(() => projections(d, 'unknown'))
})
