import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawReading, readings, readingById } from '../src/dailyReads.ts'
import { drawLab, labs, type Journal } from '../src/dailyLabs.ts'

test('daily reading: one original example and two independently linkable sources', () => {
  assert.equal(readingById.size, readings.length)
  assert.equal(readings.length, 30)
  const sources = new Set<string>()
  for (const a of readings) {
    assert.match(a.id, /^[a-z-]+$/)
    assert.match(a.source, /^https:\/\/www\.evidentlyai\.com\//)
    assert.equal(new URL(a.url).protocol, 'https:')
    assert.ok(a.title && a.body.length > 170 && a.caseTitle && a.question.length > 48)
    sources.add(a.source)
    sources.add(a.url)
  }
  assert.equal(sources.size, 60)
})
test('daily reading: independent from labs, stable today, no duplicates in a full cycle', () => {
  const rows: Journal = {}
  const seen = new Set<string>()
  for (let i = 0; i < readings.length; i++) {
    const day = new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10)
    const draw = drawReading(day, rows, 'serve')
    if (i === 0) assert.equal(draw.id, 'batch')
    assert.equal(seen.has(draw.id), false)
    seen.add(draw.id)
    rows[day] = draw
    draw.note = 'private'
    draw.checked = [1]
    assert.deepEqual(drawReading(day, rows, 'threshold'), draw)
  }
})
test('labs: old assignment survives expansion; new disciplines are eligible immediately', () => {
  const day = '2026-12-20'
  const old = { day, id: 'serve', note: '123 ms', checked: [0, 1] }
  assert.deepEqual(drawLab(day, { [day]: old }), old)
  for (const area of ['Python', 'DevOps', 'Классический ML']) {
    const i = labs.findIndex((x) => x.area === area)
    assert.ok(i >= 0)
    assert.equal(drawLab(day, {}, () => (i + 0.5) / labs.length).id, labs[i].id)
  }
})

import { caseById, recommendCase, focusFor } from '../src/evidentlyCases.ts'
import { caseIndex } from '../src/evidentlyIndex.ts'

test('Evidently: metadata only, unique IDs, HTTPS articles, no YouTube or repeated URLs', () => {
  assert.ok(caseById.size > 700)
  assert.equal(caseIndex.length, caseById.size)
  const urls = new Set<string>()
  for (const item of caseIndex) {
    const url = new URL(item.url)
    assert.equal(url.protocol, 'https:')
    assert.equal(url.username + url.password, '')
    assert.doesNotMatch(url.hostname, /youtube|youtu\.be|vimeo\.com/i)
    assert.match(item.id, /^[0-9a-f]{16}$/)
    assert.ok(item.title && item.company && item.year && focusFor(item).length > 45)
    urls.add(url.href)
  }
  assert.equal(urls.size, caseIndex.length)
})
test('Evidently: no repeated case for two complete rotations independent of 30 mini lessons', () => {
  const journal: Journal = {}
  for (let round = 0; round < 2; round++) {
    const seen = new Set<string>()
    for (let i = 0; i < caseIndex.length; i++) {
      const day = new Date(Date.UTC(2026, 0, 1 + i + round * caseIndex.length)).toISOString().slice(0, 10)
      const caseId = recommendCase(day, journal, labs[(i + round) % labs.length].id, () => 0.4)
      assert.ok(caseById.has(caseId) && !seen.has(caseId))
      seen.add(caseId)
      journal[day] = { day, id: 'batch', caseId, checked: [], note: '' }
    }
  }
})
test('existing notes and completed articles keep legacy pair; untouched case upgrades once', () => {
  const day = '2026-12-20',
    old = { day, id: 'batch', note: '', checked: [0] }
  for (const row of [
    { ...old, note: 'old note' },
    { ...old, checked: [1] },
  ])
    assert.deepEqual(drawReading(day, { [day]: row }, 'serve'), row)
  const updated = drawReading(day, { [day]: old }, 'serve')
  assert.deepEqual(updated.checked, [0])
  assert.equal(updated.id, 'batch')
  assert.match(caseById.get(updated.caseId!)!.title, /inference|serving/i)
  assert.deepEqual(drawReading(day, { [day]: updated }, 'rag'), updated)
})
