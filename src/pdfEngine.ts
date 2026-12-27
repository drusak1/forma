import { action } from './platform.ts'
import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
// A direct local worker avoids PDF.js's cross-origin blob wrapper on file://.
const resources = new URL('./pdfjs/', document.baseURI).href
class BookRange extends PDFDataRangeTransport {
  stopped = false
  onError = () => {}
  constructor(
    private token: string,
    length: number,
  ) {
    super(length, null, true)
  }
  override abort() {
    if (this.stopped) return
    this.stopped = true
    void action('reader-book', { op: 'close', token: this.token })
  }
  override requestDataRange(begin: number, end: number) {
    const read = async () => {
      const buffer = new Uint8Array(end - begin)
      for (let pos = begin; pos < end && !this.stopped;) {
        const to = Math.min(end, pos + 1024 * 1024)
        const r = await action('reader-book', { op: 'range', token: this.token, begin: pos, end: to })
        if (!r.pdfBytes || r.pdfBytes.length !== to - pos) throw Error('range')
        buffer.set(r.pdfBytes, pos - begin)
        pos = to
      }
      if (!this.stopped) this.onDataRange(begin, buffer)
    }
    void read().catch(() => {
      if (!this.stopped) this.onError()
    })
  }
}
export function loadPdf(bytes: Uint8Array | BookRange) {
  GlobalWorkerOptions.workerPort ??= new Worker(worker, { type: 'module' })
  return getDocument({
    ...(bytes instanceof BookRange
      ? { range: bytes, rangeChunkSize: 256 * 1024, disableAutoFetch: true, disableStream: true }
      : { data: new Uint8Array(bytes) }),
    enableXfa: false,
    useWasm: false,
    useWorkerFetch: false,
    standardFontDataUrl: resources + 'standard_fonts/',
    cMapUrl: resources + 'cmaps/',
    cMapPacked: true,
    wasmUrl: resources + 'wasm/',
    iccUrl: resources + 'iccs/',
    maxImageSize: 32000000,
    canvasMaxAreaInBytes: 48000000,
  })
}
export async function inspectPdf(bytes: Uint8Array) {
  const task = loadPdf(bytes)
  try {
    const doc = await task.promise
    if (!doc.numPages || doc.numPages > 400) throw Error('limit')
    return doc.numPages
  } catch (e) {
    throw Error(
      e instanceof Error && e.name === 'PasswordException'
        ? 'Для чтения нужен PDF без пароля.'
        : 'Не удалось открыть PDF. Проверь файл и лимит 400 страниц.',
    )
  } finally {
    await task.destroy()
  }
}

export async function openBook(hash: string, onError: () => void) {
  const r = await action('reader-book', { op: 'open', hash })
  if (!r.bookRange) throw Error(r.error || 'Книга недоступна.')
  const transport = new BookRange(r.bookRange.token, r.bookRange.length),
    task = loadPdf(transport)
  transport.onError = () => {
    onError()
    void task.destroy()
  }
  return task
}
export async function inspectBook(task: ReturnType<typeof loadPdf>) {
  try {
    const doc = await task.promise
    if (!doc.numPages || doc.numPages > 2500) throw Error('limit')
    const meta = await doc.getMetadata().catch(() => undefined)
    const info = meta?.info as { Title?: string; Author?: string } | undefined
    return {
      count: doc.numPages,
      title: typeof info?.Title === 'string' ? info.Title.trim() : '',
      authors: typeof info?.Author === 'string' ? info.Author.trim() : '',
    }
  } catch {
    throw Error('Не удалось открыть книгу. Нужен PDF без пароля до 2500 страниц.')
  }
}
