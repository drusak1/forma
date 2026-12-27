import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { X, ChevronLeft, ChevronRight, Paperclip } from 'lucide-react'
import Markdown from 'react-markdown'
import math from 'remark-math'
import gfm from 'remark-gfm'
import katex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import type { Subject } from './domain.ts'
import { action } from './platform.ts'
export const colors = ['#4766ed', '#9864d9', '#189d83', '#e58940', '#d06482', '#328fc7']
export const tint = (i: number) => colors[i % colors.length]
export function Badge({ s, index }: { s: Subject; index: number }) {
  const c = tint(index)
  return (
    <span className="badge" style={{ background: c + '16', color: c }}>
      <b>{Array.from(s.name)[0]?.toLocaleUpperCase('ru')}</b>
    </span>
  )
}
export function Modal({
  title,
  children,
  close,
  variant,
  leading,
}: {
  title: string
  children: ReactNode
  close: () => void
  variant?: 'profile'
  leading?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={variant === 'profile' ? 'profile-dialog' : undefined}
      aria-label={variant ? title : undefined}
      onCancel={(e) => {
        // React also dispatches cancel to parent dialogs. Escape closes only the top dialog.
        e.stopPropagation()
        e.preventDefault()
        close()
      }}
    >
      <header>
        {leading}
        <h2>{title}</h2>
        <button className="icon" aria-label="Закрыть" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  )
}
export const Rich = memo(function Rich({ text, links = true }: { text: string; links?: boolean }) {
  return (
    <div className="rich">
      <Markdown
        remarkPlugins={[math, gfm]}
        rehypePlugins={[[katex, { trust: false, maxExpand: 500, maxSize: 10 }]]}
        components={{
          img: () => null,
          table: ({ children }) => (
            <div className="md-table">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) =>
            links && href?.startsWith('https://') ? (
              <button className="link" onClick={() => action('link', href)}>
                {children}
              </button>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
})
export function Stack() {
  const [n, set] = useState(0)
  const frames = [[3], [3, 2], [3, 2, 1], [3, 2, 1, 0], [3, 2, 1], [3, 2], [3], []][n]
  const value = [0, 0, 0, 0, 1, 1, 2, 6][n]
  return (
    <>
      <h3>Факториал · вызовы функции</h3>
      <pre>{'f(n) = n == 0 ? 1 : n × f(n − 1)'}</pre>
      <div className="frames">
        {[...frames].reverse().map((k) => (
          <div key={k}>
            f({k}) = {k ? `${k} × ${n >= 4 && k === frames.at(-1) ? value : `f(${k - 1})`}` : '1'}
          </div>
        ))}
      </div>
      <p>
        {n < 3
          ? 'Новый вызов добавляет кадр наверх.'
          : n === 3
            ? 'Базовый случай. Возвращаем 1.'
            : n === 7
              ? 'Стек пуст. Результат: 6.'
              : `Сняли верхний кадр, вернули ${value}.`}
      </p>
      <div className="row">
        <button disabled={!n} onClick={() => set(n - 1)}>
          <ChevronLeft />
          Назад
        </button>
        {n + 1}/8
        <button disabled={n === 7} onClick={() => set(n + 1)}>
          Дальше
          <ChevronRight />
        </button>
      </div>
    </>
  )
}
export function Import({ add }: { add: (text: string) => void }) {
  const file = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        className="icon"
        title="Вставить текст из .md или .txt"
        onClick={() => file.current?.click()}
      >
        <Paperclip />
      </button>
      <input
        hidden
        type="file"
        ref={file}
        accept=".txt,.md"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          if (f.size > 100000) return alert('Выберите текст до 100 КБ.')
          add(await f.text())
          e.target.value = ''
        }}
      />
    </>
  )
}
