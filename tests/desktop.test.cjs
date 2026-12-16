const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  { randomUUID } = require('node:crypto')
const { store, noteFile } = require('../desktop/storage.cjs'),
  { textStream } = require('../desktop/openai.cjs')
test('vault round-trip, stale edit, file deletion and symlink protection', (t) => {
  const raw = fs.mkdtempSync(path.join(os.tmpdir(), 'forma-'))
  const folder = fs.realpathSync(raw)
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }))
  const id = randomUUID(),
    file = path.join(folder, `Forma-${id}.md`)
  noteFile(folder, id, null, 'a')
  assert.equal(noteFile(folder, id).value, 'a')
  fs.writeFileSync(file, 'b')
  assert.equal(noteFile(folder, id, 'a', 'c').conflict, true)
  assert.equal(noteFile(folder, id).value, 'b')
  assert.equal(noteFile(folder, id, 'b', 'c').value, 'c')
  fs.unlinkSync(file)
  assert.equal(noteFile(folder, id, 'c', 'd').conflict, true)
  fs.symlinkSync(__filename, file)
  assert.throws(() => noteFile(folder, id))
  assert.throws(() => noteFile(folder, '../file'))
})
test('last heartbeat after crash; no double credit for repeated opens', () => {
  const db = store(':memory:')
  db.set('personal', { chats: [{ id: 'one' }], entries: [], timer: { chat: 'one', start: 100, beat: 500 } })
  db.pause()
  db.pause()
  const rows = db.get('personal').entries
  assert.equal(rows.length, 1)
  assert.equal(rows[0].ms, 400)
  assert.equal(db.get('demo'), null)
  db.close()
})
test('stream accepts only completed replies', async () => {
  const part = 'data: {"type":"response.output_text.delta","delta":"шаг"}\n\n'
  assert.equal(await textStream(new Response(part + 'data: {"type":"response.completed"}\n\n').body), 'шаг')
  await assert.rejects(() => textStream(new Response(part).body))
})
test('response meter reads final token counts and never invents usage', async () => {
  const rows = []
  for (const usage of [
    undefined,
    { input_tokens: -1, output_tokens: 2 },
    { input_tokens: 25, output_tokens: 4, input_tokens_details: { cached_tokens: 9 }, secret: 'private' },
  ]) {
    const stream = new Response(
      'data: ' +
        JSON.stringify({
          type: 'response.completed',
          response: { usage, output: [{ content: [{ type: 'output_text', text: 'ok' }] }] },
        }) +
        '\n',
    ).body
    assert.equal(await textStream(stream, undefined, (t) => rows.push(t)), 'ok')
  }
  assert.deepEqual(rows, [{ input: 25, output: 4, cached: 9 }])
})
