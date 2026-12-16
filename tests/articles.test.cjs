const { test } = require('node:test'),
  assert = require('node:assert/strict')
const { sourceURL, extract, citations, allowed } = require('../desktop/articles.cjs')
test('only public HTTPS for reading, no local addresses, preserve arXiv version', () => {
  for (const url of [
    'http://example.org',
    'https://127.0.0.1/a',
    'https://[::1]/',
    'file:///tmp/',
    'https://a:b@example.org',
    'https://10.1.1.1',
    'https://example.org:8443',
  ])
    assert.throws(() => sourceURL(url))
  for (const address of ['127.1.1.1', '192.168.3.4', '10.1.1.1', '169.254.169.254', '127.0.0.1', '::1'])
    assert.equal(allowed(address), false)
  assert.equal(sourceURL('https://arxiv.org/abs/1706.03762v7').href, 'https://arxiv.org/pdf/1706.03762v7')
  assert.equal(
    citations({
      message: {
        items: [
          { title: ['T'], DOI: '10.1234/abc' },
          { title: ['G'], DOI: 'no' },
        ],
      },
    })[0].url,
    'https://doi.org/10.1234/abc',
  )
})
test(
  'text extraction ignores executable markup and preserves PDF pages',
  { skip: process.platform !== 'darwin' },
  async () => {
    const page = await extract(
      Buffer.from(
        '<html><title>A</title><article><script>doNotUse()</script><p>Example</p></article></html>',
      ),
      'text/html',
    )
    assert.match(page.pages[0], /Example/)
    assert.doesNotMatch(page.pages[0], /doNotUse/)
    const { execFileSync } = require('node:child_process')
    const pdf = execFileSync('/usr/sbin/cupsfilter', ['-i', 'text/plain', '-m', 'application/pdf', '-'], {
      input: 'My example',
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    assert.match((await extract(pdf)).pages[0], /My example/)
  },
)
