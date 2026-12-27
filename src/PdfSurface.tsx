import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { TextLayer, type PDFPageProxy } from 'pdfjs-dist'
import type { Anchor, Box, Pin } from './annotations.ts'
import './pdf.css'
const pct = (n: number) => `${n * 100}%`
const rect = (b: Box) => ({ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) })
export function crop(canvas: HTMLCanvasElement | null, b: Box) {
  if (!canvas || !canvas.width) throw Error('Дождись загрузки страницы.')
  const w = b.w * canvas.width,
    h = b.h * canvas.height,
    k = Math.min(1, 1800 / Math.max(w, h)),
    out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(w * k))
  out.height = Math.max(1, Math.round(h * k))
  out
    .getContext('2d')!
    .drawImage(canvas, b.x * canvas.width, b.y * canvas.height, w, h, 0, 0, out.width, out.height)
  return out.toDataURL('image/jpeg', 0.92)
}
function highlights(root: HTMLElement, p: Anchor): Box[] {
  if (p.box) return [p.box]
  const str = root.textContent || ''
  if (!str.startsWith(p.quote, p.offset)) return []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
    range = document.createRange(),
    end = p.offset + p.quote.length
  let n = 0,
    started = false
  while (walker.nextNode()) {
    const node = walker.currentNode,
      len = node.textContent?.length || 0
    if (!started && n + len > p.offset) {
      range.setStart(node, p.offset - n)
      started = true
    }
    if (started && n + len >= end) {
      range.setEnd(node, end - n)
      break
    }
    n += len
  }
  const bounds = root.parentElement!.getBoundingClientRect()
  return [...range.getClientRects()]
    .filter((r) => r.width > 1 && r.height > 1)
    .map((r) => ({
      x: (r.left - bounds.left) / bounds.width,
      y: (r.top - bounds.top) / bounds.height,
      w: r.width / bounds.width,
      h: r.height / bounds.height,
    }))
}
export function PdfSurface({
  page,
  width,
  canvas,
  area,
  chosen,
  select,
  ready,
  fail,
  pins,
  open,
  activate,
}: {
  page: PDFPageProxy
  width: number
  canvas: RefObject<HTMLCanvasElement | null>
  area: boolean
  chosen?: Anchor
  select: (a?: Anchor) => void
  ready: (text: string) => void
  fail: (msg: string) => void
  pins: Pin[]
  open: string[]
  activate: (list: Pin[]) => void
}) {
  const layer = useRef<HTMLDivElement>(null),
    start = useRef<{ x: number; y: number } | null>(null),
    [drag, setDrag] = useState<Box>(),
    [loaded, setLoaded] = useState(false)
  const view = page.getViewport({ scale: 1 }),
    height = Math.round((width * view.height) / view.width)
  useEffect(() => {
    const output = canvas.current!,
      root = layer.current!,
      wrap = root.parentElement!
    const scale = width / view.width,
      vp = page.getViewport({ scale })
    if (!Number.isFinite(height) || height < 1 || height > 13000) {
      fail('Неподдерживаемые пропорции страницы.')
      return
    }
    const pixel = Math.min(2, Math.sqrt(10000000 / (width * height)), 15000 / height)
    output.width = Math.ceil(width * pixel)
    output.height = Math.ceil(height * pixel)
    wrap.style.setProperty('--total-scale-factor', String(scale * page.userUnit))
    root.replaceChildren()
    setLoaded(false)
    const render = page.render({ canvas: output, viewport: vp, transform: [pixel, 0, 0, pixel, 0, 0] })
    let stale = false,
      tl: TextLayer | undefined
    render.promise
      .then(async () => {
        if (stale) return
        try {
          tl = new TextLayer({ container: root, viewport: vp, textContentSource: page.streamTextContent() })
          await tl.render()
          // Preserve line breaks in the plain offsets used for exact citation anchors.
          root.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
        } catch {
          if (!stale) root.replaceChildren()
        }
        if (!stale) {
          setLoaded(true)
          ready(root.textContent || '')
        }
      })
      .catch(() => {
        if (!stale) fail('Не удалось показать страницу PDF.')
      })
    return () => {
      stale = true
      render.cancel()
      tl?.cancel()
    }
  }, [page, width])
  const boxes =
    loaded && layer.current ? pins.flatMap((p) => highlights(layer.current!, p).map((b) => ({ b, p }))) : []
  function capture() {
    const root = layer.current,
      sel = window.getSelection()
    if (!root || !sel?.rangeCount || sel.isCollapsed) return false
    const r = sel.getRangeAt(0)
    if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return false
    const prefix = document.createRange()
    prefix.selectNodeContents(root)
    prefix.setEnd(r.startContainer, r.startOffset)
    const quote = r.toString()
    if (!quote.trim()) return false
    select({ index: page.pageNumber - 1, offset: prefix.toString().length, quote })
    return true
  }
  function coords(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect(),
      unit = (n: number) => Math.max(0, Math.min(1, n))
    return { x: unit((e.clientX - r.left) / r.width), y: unit((e.clientY - r.top) / r.height) }
  }
  function rectangle(e: PointerEvent<HTMLDivElement>) {
    const a = start.current!,
      b = coords(e)
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
  }
  return (
    <>
      <div
        className={'pdf-page' + (area ? ' drawing' : '')}
        style={{ width, height }}
        data-ready={loaded}
        onPointerDown={(e) => {
          if (area && loaded) {
            e.preventDefault()
            start.current = coords(e)
            e.currentTarget.setPointerCapture(e.pointerId)
          }
        }}
        onPointerMove={(e) => {
          if (start.current) setDrag(rectangle(e))
        }}
        onPointerCancel={() => {
          start.current = null
          setDrag(undefined)
        }}
        onPointerUp={(e) => {
          if (!start.current) {
            if (!capture()) {
              if (window.getSelection()?.toString().trim()) {
                select()
                return
              }
              const { x, y } = coords(e)
              const hits = pins.filter((p) =>
                boxes.some(
                  ({ p: t, b }) => t === p && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
                ),
              )
              if (hits.length) activate(hits)
              else select()
            }
            return
          }
          const box = rectangle(e)
          start.current = null
          setDrag(undefined)
          if (box.w * width >= 6 && box.h * height >= 6)
            select({ index: page.pageNumber - 1, offset: 0, quote: `Область · стр. ${page.pageNumber}`, box })
        }}
        onKeyUp={() => capture()}
      >
        <canvas ref={canvas} aria-label={`Страница PDF ${page.pageNumber}`} />
        <div className="pdf-text textLayer" ref={layer} />
        {boxes.map(({ b, p }, i) => (
          <span
            key={p.id + ':' + i}
            data-pins={p.id}
            className={'pdf-highlight' + (open.includes(p.id) ? ' active' : '')}
            style={rect(b)}
          />
        ))}
        {(drag || chosen?.box) && <span className="pdf-crop" style={rect((drag || chosen?.box)!)} />}
      </div>
    </>
  )
}
