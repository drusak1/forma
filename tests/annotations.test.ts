import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anchor, pinResults, sourcePin, spans } from '../src/annotations.ts'
import { articleFrom } from '../src/research.ts'
const text = 'Вступление. Дважды. Дважды. 💡 Сначала проверим гипотезу. Затем проверим результат.'
const article = articleFrom({ title: 'Доклад', authors: '', pages: [text], pdf: false })
test('AI highlights require unambiguous exact matches inside the chosen scope', () => {
  const target = anchor(article, text, 0)
  const row = (quote: string) => ({ title: 'Идея', quote, body: 'Обоснование' })
  const pins = pinResults(
    target,
    'key',
    JSON.stringify([row('Дважды'), row('Такого нет'), row('Сначала проверим'), row('Сначала проверим')]),
  )
  assert.equal(pins.length, 1)
  assert.equal(pins[0].offset, text.indexOf('Сначала'))
  const local = anchor(article, 'Дважды.', text.lastIndexOf('Дважды.'))
  assert.equal(pinResults(local, 'key', JSON.stringify([row('Дважды')]))[0].offset, local.offset)
  assert.throws(() => pinResults(local, 'key', JSON.stringify([row('Вступление')])))
  assert.throws(() => anchor(article, 'Дважды', 0))
  assert.throws(() => pinResults(target, 'key', 'not json'))
})
test('overlapping pins keep original text intact; only DOI results can be attached', () => {
  const make = (quote: string) => anchor(article, quote, text.indexOf(quote))
  const a = pinResults(make('Сначала проверим'), 'guide', 'первый')[0],
    b = pinResults(make('проверим гипотезу.'), 'explain', 'второй')[0]
  const parts = spans(text, [a, b])
  assert.equal(parts.map((x) => x.text).join(''), text)
  assert.equal(parts.find((x) => x.pins.length === 2)?.text, 'проверим')
  for (const url of ['https://doi.org.evil/10.1010/test', 'javascript:alert(1)', 'https://example.com'])
    assert.throws(() => sourcePin(a, { title: 'test', authors: '', url }))
})
