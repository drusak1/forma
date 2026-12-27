// Import text, never navigate an Electron window to an untrusted page or run article code.
const https = require('node:https'),
  dns = require('node:dns/promises'),
  fs = require('node:fs/promises')
const { BlockList, isIPv4 } = require('node:net')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { join, basename } = require('node:path')
const { tmpdir } = require('node:os')
const exec = promisify(execFile)
const maxBytes = 12 * 1024 * 1024
const maxLocalPdf = 64 * 1024 * 1024
const excluded = new BlockList()
for (const range of [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
]) {
  const [ip, bits] = range.split('/')
  excluded.addSubnet(ip, Number(bits))
}
const allowed = (ip) => isIPv4(ip) && !excluded.check(ip)
function sourceURL(input) {
  if (typeof input !== 'string' || input.length > 2048) throw Error('url')
  const url = new URL(input)
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.includes('.') ||
    url.hostname.endsWith('.local') ||
    (isIPv4(url.hostname) && !allowed(url.hostname))
  )
    throw Error('url')
  const id =
    url.hostname === 'arxiv.org' &&
    url.pathname.match(/^\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)(?:\.pdf)?\/?$/)?.[1]
  return id ? new URL('https://arxiv.org/pdf/' + id) : url
}
async function download(input, { limit = maxBytes, consume } = {}) {
  const signal = AbortSignal.timeout(consume ? 120000 : 24000)
  let url = sourceURL(input)
  for (let i = 0; i < 5; i++) {
    // Pin one verified public IPv4 address for each hop, preserving TLS hostname checks.
    const { address } = await dns.lookup(url.hostname, { family: 4 })
    if (!allowed(address)) throw Error('address')
    const res = await new Promise((resolve, reject) =>
      https
        .get(
          url,
          {
            agent: false,
            family: 4,
            lookup: (_host, _opts, cb) => cb(null, address, 4),
            signal,
            headers: { 'User-Agent': 'Forma-Reader/0.3.5', 'Accept-Encoding': 'identity' },
          },
          resolve,
        )
        .on('error', reject),
    )
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
      res.destroy()
      url = sourceURL(new URL(res.headers.location, url).href)
      continue
    }
    if (res.statusCode !== 200 || Number(res.headers['content-length']) > limit) {
      res.destroy()
      throw Error('http')
    }
    if (consume) return consume(res, url.href)
    const chunks = []
    let n = 0
    for await (const part of res) {
      n += part.length
      if (n > maxBytes) throw Error('size')
      chunks.push(part)
    }
    return { bytes: Buffer.concat(chunks), type: String(res.headers['content-type'] || ''), url: url.href }
  }
  throw Error('redirect')
}
const pdfScript = `ObjC.import('PDFKit');
function run(args){
 const doc=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(args[0]));
 if(!doc||doc.isLocked||doc.pageCount>400)throw Error('pdf');
 const pages=[];let size=0;
 for(let i=0;i<doc.pageCount;i++){
 const t=ObjC.unwrap(doc.pageAtIndex(i).string)||'';
 size+=t.length;if(size>400000)throw Error('size');pages.push(t);
 }
 const attrs=ObjC.deepUnwrap(doc.documentAttributes)||{};
 return JSON.stringify({pages:pages,title:attrs.Title||'',authors:attrs.Author||''});
}`
async function extract(bytes, type = '', label = '') {
  if (!bytes.length || bytes.length > maxBytes) throw Error('size')
  const dir = await fs.mkdtemp(join(tmpdir(), 'forma-reading-'))
  const opt = { timeout: 18000, maxBuffer: 3000000, encoding: 'utf8' }
  try {
    const pdf = bytes.subarray(0, 5).toString() === '%PDF-'
    const path = join(dir, pdf ? 'article.pdf' : 'article.html')
    let pages,
      title = '',
      authors = ''
    if (pdf) {
      await fs.writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
      const result = await exec('/usr/bin/osascript', ['-l', 'JavaScript', '-e', pdfScript, path], opt)
      ;({ pages, title, authors } = JSON.parse(result.stdout))
    } else {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (text.includes('\0') || type.includes('pdf')) throw Error('format')
      if (/html/i.test(type) || /<(?:!doctype html|html)\b/i.test(text.slice(0, 500))) {
        title = text.match(/<title[^>]*>([^<]{1,400})</i)?.[1] || ''
        const article = text.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] || text
        await fs.writeFile(
          path,
          article.replace(/<(script|style|iframe|svg|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' '),
          { flag: 'wx', mode: 0o600 },
        )
        const r = await exec(
          '/usr/bin/textutil',
          [
            '-convert',
            'txt',
            '-format',
            'html',
            '-encoding',
            'UTF-8',
            '-inputencoding',
            'UTF-8',
            '-noload',
            '-nostore',
            '-stdout',
            path,
          ],
          opt,
        )
        pages = [r.stdout]
      } else if (!type || /^text\//i.test(type)) pages = [text]
      else throw Error('format')
    }
    if (!pages.some((x) => x.trim()) || pages.join('').length > 400000) throw Error('empty')
    return {
      pdf,
      title: String(
        title ||
          label ||
          pages
            .find((x) => x.trim())
            .trim()
            .split('\n')[0],
      )
        .trim()
        .slice(0, 250),
      authors: String(authors || '').slice(0, 500),
      pages,
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
}
function citations(json) {
  return (json.message?.items || [])
    .flatMap((x) => {
      if (!x.title?.[0] || !/^10\.\d{4,9}\/[^\s]+$/i.test(x.DOI || '')) return []
      return [
        {
          title: String(x.title[0]).slice(0, 250),
          authors: (x.author || [])
            .slice(0, 5)
            .map((a) => a.family)
            .join(', ')
            .slice(0, 500),
          year: x.issued?.['date-parts']?.[0]?.[0],
          url: 'https://doi.org/' + x.DOI,
        },
      ]
    })
    .slice(0, 5)
}
const isPdf = (b) => b.subarray(0, 5).toString() === '%PDF-'
async function articles(data, pick, stage) {
  try {
    if (data.op === 'search') {
      const query = String(data.query || '')
        .trim()
        .slice(0, 250)
      if (!query) return { papers: [] }
      const { bytes } = await download(
        'https://api.crossref.org/works?rows=5&query.bibliographic=' + encodeURIComponent(query),
      )
      return { papers: citations(JSON.parse(bytes.toString())) }
    }
    if (data.op === 'link') {
      const { bytes, type, url } = await download(data.url)
      if (stage && isPdf(bytes)) return stage(bytes, basename(new URL(url).pathname).slice(0, 250), url)
      return {
        article: {
          ...(await extract(bytes, type)),
          url: sourceURL(data.url).hostname === 'arxiv.org' ? url : data.url,
        },
      }
    }
    if (data.op === 'file') {
      const file = await pick()
      if (!file) return {}
      const stat = await fs.lstat(file)
      const limit = stage && /\.pdf$/i.test(file) ? maxLocalPdf : maxBytes
      if (!stat.isFile() || stat.size > limit || !/\.(pdf|txt|md)$/i.test(file)) throw Error('file')
      const bytes = await fs.readFile(file)
      if (bytes.length > limit) throw Error('size')
      if (stage && isPdf(bytes)) return stage(bytes, basename(file))
      return { article: await extract(bytes, '', basename(file)) }
    }
  } catch {
    return {
      error:
        data.op === 'search'
          ? 'Crossref недоступен. Проверь подключение.'
          : 'Не удалось открыть источник. Нужен локальный PDF до 64 МБ либо открытый HTTPS-адрес, TXT или MD до 12 МБ. Можно вставить фрагмент вручную.',
    }
  }
  return { error: 'Неизвестный формат.' }
}
module.exports = { download, articles, sourceURL, extract, citations, allowed }
