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
test('PDF store only serves referenced bytes, blocks a changed local copy, and removes only unreferenced files', async (t) => {
  const fs = require('node:fs'),
    path = require('node:path'),
    dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'article-cache-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const articles = [],
    db = { get: () => ({ subjects: [{ articles }] }) },
    cache = require('../desktop/article-pdfs.cjs').articlePdfs(dir, db),
    bytes = Buffer.from('%PDF-1.6'),
    { hash } = cache.stage(bytes, 'Doc').pdfFile
  const read = () => cache.handle({ op: 'pdf-read', hash })
  assert.ok((await cache.handle({ op: 'pdf-read', hash: '../other' })).error)
  assert.deepEqual(await cache.handle({ op: 'pdf-store', hash }), {})
  assert.ok((await read()).error)
  articles.push({ pdfHash: hash })
  await cache.handle({ op: 'pdf-remove', hash })
  assert.deepEqual((await read()).pdfBytes, bytes)
  const file = path.join(dir, 'article-pdfs', hash + '.pdf')
  fs.writeFileSync(file, 'modified')
  assert.ok((await read()).error)
  articles.pop()
  await cache.handle({ op: 'pdf-remove', hash })
  assert.equal(fs.existsSync(file), false)
})
test('book cache: range permissions, duplicate references, integrity and non-destructive removal', async (t) => {
  const fs = require('node:fs'),
    path = require('node:path'),
    dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'book-cache-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const personal = { subjects: [{ readerBooks: [] }], readerBooks: [] },
    cache = require('../desktop/reader-books.cjs').readerBooks(dir, { get: () => personal }),
    file = path.join(dir, 'source.pdf')
  fs.writeFileSync(file, '%PDF-1.6...')
  const { hash } = (await cache.handle({ op: 'file' }, async () => file)).bookFile
  const { token } = (await cache.handle({ op: 'open', hash })).bookRange
  const read = (begin, end, id = token) => cache.handle({ op: 'range', token: id, begin, end })
  assert.ok((await read(0, 5, 'wrong')).error)
  assert.ok((await read(-1, 5)).error)
  assert.ok((await read(0, 500)).error)
  assert.equal((await read(0, 5)).pdfBytes.toString(), '%PDF-')
  assert.deepEqual(await cache.handle({ op: 'store', hash }), {})
  personal.subjects[0].readerBooks.push({ pdfHash: hash })
  assert.equal((await read(0, 5)).pdfBytes.toString(), '%PDF-')
  await cache.handle({ op: 'close', token })
  assert.ok((await read(0, 5)).error)
  await cache.handle({ op: 'remove', hash })
  const saved = path.join(dir, 'reader-books', hash + '.pdf')
  assert.ok(fs.existsSync(saved))
  fs.writeFileSync(saved, 'changed')
  assert.ok((await cache.handle({ op: 'open', hash })).error)
  personal.subjects[0].readerBooks = []
  await cache.handle({ op: 'remove', hash })
  assert.equal(fs.existsSync(saved), false)
  assert.equal(fs.readFileSync(file, 'utf8'), '%PDF-1.6...')
})
