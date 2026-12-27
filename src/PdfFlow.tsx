import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Anchor, Pin } from './annotations.ts'
import { PdfSurface } from './PdfSurface.tsx'
export type Sheet = { canvas: HTMLCanvasElement; text: string }
type Props = {
  doc: PDFDocumentProxy
  zoom: number
  jump: { index: number; pin?: string }
  current: number
  area: boolean
  selection?: Anchor
  select: (p?: Anchor) => void
  active: (i: number) => void
  sheet: (i: number, s?: Sheet) => void
  pins: Pin[]
  open: string[]
  activate: (p: Pin[]) => void
}
function Leaf({
  i,
  width,
  props,
  measure,
}: {
  i: number
  width: number
  props: Props
  measure: (i: number, ratio: number) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    [page, set] = useState<PDFPageProxy>(),
    [error, report] = useState('')
  useEffect(() => {
    let disposed = false,
      leaf: PDFPageProxy | undefined
    props.doc
      .getPage(i + 1)
      .then((p) => {
        if (disposed) return
        leaf = p
        const v = p.getViewport({ scale: 1 })
        measure(i, v.height / v.width)
        set(p)
      })
      .catch(() => {
        if (!disposed) report('Не удалось открыть страницу.')
      })
    return () => {
      disposed = true
      leaf?.cleanup()
    }
  }, [props.doc, i])
  useLayoutEffect(() => () => props.sheet(i), [i, width])
  if (error) return <small>{error}</small>
  if (!page) return null
  return (
    <PdfSurface
      key={width}
      page={page}
      width={width}
      area={props.area}
      canvas={canvas}
      chosen={props.selection?.index === i ? props.selection : undefined}
      select={props.select}
      ready={(text) => props.sheet(i, { text, canvas: canvas.current! })}
      fail={report}
      pins={props.pins.filter((p) => p.index === i)}
      open={props.open}
      activate={props.activate}
    />
  )
}
function locate(offsets: number[], top: number) {
  let lo = 0,
    hi = offsets.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (offsets[mid] <= top) lo = mid
    else hi = mid
  }
  return lo
}
export function PdfFlow(props: Props) {
  const root = useRef<HTMLDivElement>(null),
    [size, resize] = useState({ w: 0, h: 0 }),
    [ratios, store] = useState<Record<number, number>>({}),
    [range, windowOf] = useState([props.current, props.current]),
    last = useRef<number[]>([]),
    target = useRef<Props['jump'] | undefined>(undefined),
    pending = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const el = root.current!
    const read = () => resize({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(read)
    observer.observe(el)
    read()
    return () => observer.disconnect()
  }, [])
  const width = Math.round(Math.max(280, Math.min(860, size.w - 36)) * props.zoom)
  const offsets = useMemo(() => {
    const list = [14]
    for (let i = 0; i < props.doc.numPages; i++)
      list.push(list[i] + Math.round(width * (ratios[i] || 1.35)) + 16)
    return list
  }, [props.doc, width, ratios])
  function measure(i: number, r: number) {
    if (Number.isFinite(r) && r > 0 && r < 12) store((old) => (old[i] === r ? old : { ...old, [i]: r }))
  }
  function track() {
    const el = root.current!,
      y = el.scrollTop,
      h = el.clientHeight
    const start = locate(offsets, y),
      end = locate(offsets, y + h - 1)
    windowOf((prev) => (prev[0] === start && prev[1] === end ? prev : [start, end]))
    const focus =
      y > 0 && y + h >= el.scrollHeight - 1
        ? props.doc.numPages - 1
        : locate(offsets, y + Math.min(h * 0.38, Math.max(0, offsets[start + 1] - offsets[start] - 17)))
    if (focus !== props.current && !pending.current) props.active(focus)
  }
  useLayoutEffect(() => {
    const el = root.current!,
      old = last.current
    if (!size.w) return
    if (target.current !== props.jump) {
      target.current = props.jump
      pending.current = props.jump.pin
      el.scrollTop = offsets[props.jump.index] - 14
      el.scrollLeft = Math.max(0, (width - size.w) / 2)
    } else if (old.length && old !== offsets) {
      const n = locate(old, el.scrollTop),
        fraction = (el.scrollTop - old[n]) / (old[n + 1] - old[n])
      el.scrollTop = offsets[n] + fraction * (offsets[n + 1] - offsets[n])
      if (el.scrollWidth > size.w && el.scrollLeft === 0) el.scrollLeft = (el.scrollWidth - size.w) / 2
    }
    last.current = offsets
    track()
  }, [offsets, props.jump, size])
  useEffect(() => {
    if (!props.jump.pin) return
    const el = root.current!
    let disposed = false
    const find = () => {
      if (disposed || !pending.current) return
      const pin = el.querySelector<HTMLElement>(`[data-pins="${CSS.escape(pending.current)}"]`)
      if (pin) {
        pending.current = undefined
        pin.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    const observer = new MutationObserver(find)
    observer.observe(el, { subtree: true, childList: true })
    find()
    const timer = setTimeout(() => {
      pending.current = undefined
      observer.disconnect()
    }, 4000)
    return () => {
      disposed = true
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [props.jump])
  const first = Math.max(0, range[0] - 1),
    end = Math.min(props.doc.numPages, range[1] + 2)
  return (
    <div
      ref={root}
      className="pdf-scroll"
      tabIndex={0}
      role="region"
      aria-label="Страницы документа"
      onScroll={track}
      onWheel={() => {
        pending.current = undefined
      }}
    >
      <div className="pdf-stack" style={{ width, height: offsets.at(-1) }}>
        {!!size.w &&
          Array.from({ length: end - first }, (_, k) => first + k).map((i) => (
            <div
              key={i}
              className="pdf-sheet"
              data-page={i + 1}
              data-current={i === props.current}
              style={{ top: offsets[i], height: offsets[i + 1] - offsets[i] - 16 }}
            >
              <Leaf i={i} props={props} width={width} measure={measure} />
            </div>
          ))}
      </div>
    </div>
  )
}
