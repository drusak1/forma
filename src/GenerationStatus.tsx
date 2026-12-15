import { useEffect, useState } from 'react'
export function GenerationStatus() {
  const [seconds, tick] = useState(0),
    [size, set] = useState(0)
  useEffect(() => {
    const start = Date.now(),
      timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    const off = window.forma?.onProgress(set)
    return () => {
      clearInterval(timer)
      off?.()
    }
  }, [])
  return (
    <small role="status">
      {seconds} с · {size ? `Получено ${size.toLocaleString('ru')} знаков` : 'Жду начала ответа'}
    </small>
  )
}
