import { test } from 'node:test'
import assert from 'node:assert/strict'
import { descent, windowTrace, spelling, wordGaps, referenceLinks } from '../src/experiments.ts'

test('descent matches the quadratic, including oscillation, stationary and divergent paths', () => {
  assert.deepEqual(descent(0.5, 4, 3).points, [4, 2, 1, 0.5])
  assert.deepEqual(descent(1.5, 4, 3).points, [4, -2, 1, -0.5])
  assert.deepEqual(descent(2, 4, 3).points, [4, -4, 4, -4])
  assert.equal(descent(2, 4, 1).behavior, 'Та же ошибка')
  assert.equal(descent(2.5, 0, 1).behavior, 'Та же ошибка')
  assert.equal(descent(2.5, -5, 20).behavior, 'Дальше от минимума')
  assert.match(descent(1, 3, 7).code, /range\(7\)/)
  assert.throws(() => descent(NaN, 1, 1))
  assert.throws(() => descent(1, 1, 21))
})
test('window is unique, left never moves backwards, and best matches brute force', () => {
  for (const text of [
    '',
    'abba',
    'łódź',
    '🦊🐺🦊',
    'abAcaab',
    'dvdf',
    'aaaaa',
    'a'.repeat(100),
    'pwwkew',
    'ab cb',
  ]) {
    const { chars, frames, best } = windowTrace(text)
    assert.ok(chars.length <= 32)
    let expected = 0
    for (const f of frames) {
      assert.ok(f.left >= f.before)
      const part = chars.slice(f.left, f.right + 1)
      assert.equal(new Set(part).size, part.length)
      for (let i = 0; i <= f.right; i++) {
        const t = chars.slice(i, f.right + 1)
        if (new Set(t).size === t.length) expected = Math.max(expected, t.length)
      }
      assert.equal(f.best, expected)
    }
    assert.equal(best, expected)
  }
})
test('word drill accepts equivalent unicode and apostrophes, not missing Polish diacritics', () => {
  assert.equal(spelling('Łódź', ' łO\u0301dz\u0301 '), 'exact')
  assert.equal(spelling('Łódź', 'lodz'), 'marks')
  assert.equal(spelling('Łódź', 'Łódka'), 'different')
  assert.equal(spelling('don’t', "don't"), 'exact')
  assert.deepEqual(wordGaps('   1 '), [])
  const line = 'We don’t speak Polish. Żółć!'
  const parts = wordGaps(line)
  assert.equal(parts[1].word, 'don’t')
  assert.equal(parts.at(-1)?.word, 'Żółć')
  for (const gap of parts) assert.equal(gap.before + gap.word + gap.after, line)
})
test('source identifiers are deduplicated and converted only to fixed HTTPS resolvers', () => {
  assert.deepEqual(
    referenceLinks(
      'doi:10.5555/test(abc). https://doi.org/10.5555/test(abc) (arXiv:1706.03762v1) https://arxiv.org/pdf/1706.03762v1.pdf',
    ),
    ['https://doi.org/10.5555/test(abc)', 'https://arxiv.org/abs/1706.03762v1'],
  )
  assert.deepEqual(referenceLinks('javascript:alert(1) http://example.org 10.1/invalid 10.1234/../test'), [])
  assert.equal(referenceLinks(Array.from({ length: 20 }, (_, i) => '10.1234/x' + i).join(' ')).length, 8)
})
