import { test } from 'node:test'
import a from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { blank, uid, shift } from '../src/domain.ts'
import { recall } from '../src/journal.ts'
import { acceptPackets, previewPackets } from '../src/knowledgeImport.ts'
import reader from '../desktop/knowledge-inbox.cjs'
const concept = {
  term: 'zależeć od',
  section: 'Рекция',
  definition: 'Зависеть от. To zależy od pogody.',
  quote: 'После od нужен родительный падеж.',
}
const text = (concepts = [concept]) =>
  '```json\n' +
  JSON.stringify({ format: 'forma-knowledge-v1', subject: 'Польский', source: 'Урок', concepts }) +
  '\n```'
const state = {
  ...blank(),
  subjects: [{ id: uid(), name: 'Польский', source: '', goal: '', plans: [], note: '', rule: '' }],
}
test('knowledge inbox: selection only, scoped dedup, stale preview and source retention', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'forma-inbox-'))),
    dir = join(root, 'Знания', 'Входящие')
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(
      join(dir, 'lesson.md'),
      text([concept, { ...concept, term: 'ZALEŻEĆ  OD' }, { ...concept, term: 'Drugi' }]),
    )
    const inbox = reader.scan(root)
    const view = previewPackets(state, inbox)
    a.equal(view.duplicates, 1)
    a.equal(view.rows.length, 2)
    const keys = new Set([view.rows[0].key]),
      today = '2026-12-20'
    const added = acceptPackets(state, inbox, keys, today)
    a.equal(added.journal?.cards?.length, 1)
    a.equal(added.journal?.cards?.[0].origin?.source, 'Урок')
    a.equal(recall(added, today).picked.length, 0)
    a.deepEqual(
      recall(added, shift(today, 1)).picked.map((r) => r.title),
      [concept.term],
    )
    const paused = {
      ...added,
      journal: { ...added.journal, priorities: { [state.subjects[0].id]: { mode: 'pause' as const } } },
    }
    a.equal(recall(paused, shift(today, 1)).picked.length, 0)
    a.equal(acceptPackets(added, inbox, keys, today), added)
    writeFileSync(join(dir, 'lesson.md'), text())
    a.equal(acceptPackets(state, reader.scan(root), keys, today), state)
    a.equal(previewPackets({ ...state, subjects: [] }, inbox).rows.length, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
test('knowledge inbox: malformed, oversized and symlinked files are not admitted', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'forma-guard-'))),
    dir = join(root, 'Знания', 'Входящие')
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(root, 'outside.md'), text())
    symlinkSync(join(root, 'outside.md'), join(dir, 'link.md'))
    writeFileSync(join(dir, 'bad.md'), 'wrong')
    writeFileSync(join(dir, 'big.md'), ' '.repeat(65537) + text())
    writeFileSync(join(dir, 'ok.md'), text())
    const r = reader.scan(root)
    a.equal(r.packets.length, 1)
    a.equal(r.issues.length, 3)
    a.throws(() => reader.parse(text(Array(6).fill(concept))))
    a.throws(() => reader.parse(text([{ ...concept, term: '![[hidden]]' }])))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
