import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blank } from '../src/domain.ts'
import { addMorning, editDay, sleepHours } from '../src/journal.ts'
import { weeklyData } from '../src/weekly.ts'
import { ouraLines } from '../desktop/oura-lines.mjs'
const day = '2027-01-01'
test('Oura: one morning per date, partial retries preserve the journal and manual values win', () => {
  const entry = { sleep: 6.25, energy: 1, vitality: 2, mood: 3, text: 'private', focus: 'today' }
  const d = editDay(blank(), day, entry),
    a = addMorning(d, day, { sleep: 28000, readiness: 75 }),
    b = addMorning(a, day, { steps: 8712, activityDay: '2026-12-31', sleep: 29000 })
  const updated = b.journal?.days?.[day]
  assert.deepEqual(updated, {
    ...entry,
    oura: { sleep: 29000, readiness: 75, steps: 8712, activityDay: '2026-12-31' },
  })
  assert.equal(addMorning(b, day, { steps: 8712 }), b)
  assert.equal(addMorning(b, day, {}), b)
  assert.equal(sleepHours(updated), 6.25)
  assert.equal(sleepHours({ sleep: 0, oura: { sleep: 28800 } }), 0)
  assert.equal(sleepHours({ oura: { sleep: 28800 } }), 8)
  assert.deepEqual(weeklyData(b, day), weeklyData(d, day))
  assert.deepEqual(weeklyData(b, day), weeklyData(blank(), day))
  assert.match(ouraLines(updated!.oura!).join(' '), /8 ч 3 мин.*2026-12-31.*8712/)
})

import { ouraBrief } from '../desktop/oura-lines.mjs'
test('Oura: all score bands including boundaries and mixed readiness; no invented judgment on missing values', () => {
  for (const [score, sleepText, readyText] of [
    [0, 'неважно', 'нужен отдых'],
    [59, 'неважно', 'нужен отдых'],
    [60, 'средним', 'не полностью'],
    [69, 'средним', 'не полностью'],
    [70, 'хорошим', 'хорошо восстановился'],
    [84, 'хорошим', 'хорошо восстановился'],
    [85, 'отличным', 'отлично восстановился'],
    [100, 'отличным', 'отлично восстановился'],
  ] as const) {
    assert.ok(ouraBrief({ sleepScore: score }).includes(sleepText))
    assert.ok(ouraBrief({ readiness: score }).includes(readyText))
  }
  assert.match(ouraBrief({ sleepScore: 85, readiness: 57 }), /отличным, но .*нужен отдых/)
  assert.match(ouraBrief({ sleepScore: 40, readiness: 80 }), /неважно, зато .*хорошо восстановился/)
  assert.doesNotMatch(ouraBrief({ activityDay: '2026-12-31', activity: 91 }), /сон|восстан|сложной/)
  assert.match(ouraBrief({ temperature: 1.5, hrv: 20, pulse: 100 }), /не хватает/)
  assert.equal(ouraBrief({ sleep: 27000 }), 'По данным кольца, ты спал 7 ч 30 мин.')
  assert.equal(ouraBrief({ steps: 0, activityDay: '2026-12-31' }), 'Вчера кольцо насчитало 0 шагов.')
})
test('Oura: personal comparison uses only the last seven earlier local days, at least four nights, median and a 30 minute margin', () => {
  const night = (n: number) => ({ oura: { sleep: n * 3600 } })
  const few = {
    '2026-12-31': night(7),
    '2026-12-30': night(7),
    '2026-12-29': night(11),
    '2026-12-28': { sleep: 5 },
    '2026-12-24': night(10),
    [day]: night(12),
    '2027-01-02': night(12),
  }
  assert.doesNotMatch(ouraBrief({ sleep: 30000 }, day, few), /обычного/)
  const days = { ...few, '2026-12-25': night(6) }
  assert.match(ouraBrief({ sleep: 27000 }, day, days), /на 30 мин дольше/)
  assert.match(ouraBrief({ sleep: 21600 }, day, days), /на 1 ч меньше/)
  assert.doesNotMatch(ouraBrief({ sleep: 26999 }, day, days), /обычного/)
})
