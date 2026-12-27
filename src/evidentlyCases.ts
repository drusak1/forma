import { caseIndex } from './evidentlyIndex.ts'
import { labById, type Journal } from './dailyLabs.ts'

export const catalogueUrl = 'https://www.evidentlyai.com/ml-system-design'
export const caseById = new Map(caseIndex.map((c) => [c.id, c]))
type Study = (typeof caseIndex)[number]
// Match only public metadata; no personal history or third-party requests.
const interests: Record<string, RegExp> = {
  Сервинг: /\b(inference|serving|latency|throughput|real.time|scaling)\b/i,
  Инференс: /inference|serving|quantiz|latency|fp8/i,
  Дистилляция: /distill|small language|fine.tun|training/i,
  Обучение: /training|fine.tun|adaptation|labeling/i,
  RL: /reinforcement|bandit|reward|human feedback/i,
  'Оценка LLM': /evaluat|judge|benchmark|hallucinat/i,
  Деплой: /deploy|scaling|platform|infrastructure/i,
  Мониторинг: /monitor|anomal|alert|observabil/i,
  Надёжность: /reliab|outage|incident|failure|resilien/i,
  Поиск: /search|retrieval|ranking|embedding/i,
  RAG: /\brag\b|retrieval|rerank|embedding/i,
  Python: /python|performance|profiling|optimiza|code review/i,
  DevOps: /infrastructure|incident|monitor|automation|platform|deploy/i,
  Данные: /data quality|pipeline|data analytics|extract|labeling/i,
  'Классический ML': /forecast|detection|classification|prediction/i,
  Оценка: /metric|experiment|evaluat|precision|testing/i,
}
function score(c: Study, area: string) {
  const match = interests[area]?.test(`${c.title} ${c.tech} ${c.tags.join(' ')}`)
  const llm = ['Сервинг', 'Инференс', 'Оценка LLM', 'Дистилляция', 'Обучение', 'RL'].includes(area)
  return (
    (match ? 6 : 0) +
    (llm && c.tech === 'Generative AI & LLM' ? 3 : 0) +
    (area === 'Классический ML' && c.tech === 'Predictive ML' ? 3 : 0) +
    (area === 'Сервинг' && /throughput|inference/i.test(c.title) && !/causal inference/i.test(c.title)
      ? 1
      : 0)
  )
}
export function recommendCase(day: string, journal: Journal, labId: string, random = Math.random) {
  const recent = Object.values(journal)
    .filter((x) => x.day < day && x.caseId && caseById.has(x.caseId))
    .sort((a, b) => b.day.localeCompare(a.day))
  const avoid = new Set(recent.slice(0, 5).map((x) => caseById.get(x.caseId!)!.company.toLowerCase()))
  const lastTech = caseById.get(recent[0]?.caseId ?? '')?.tech
  // Rebuild cycles in date order so successive cycles can have different permutations.
  const seen = new Set<string>()
  for (const entry of recent.reverse()) {
    seen.add(entry.caseId!)
    if (seen.size === caseIndex.length) seen.clear()
  }
  const area = labById.get(labId)?.area ?? ''
  let best = -Infinity,
    winner = caseIndex[0]
  for (const c of caseIndex) {
    if (seen.has(c.id)) continue
    const rank =
      score(c, area) -
      (avoid.has(c.company.toLowerCase()) ? 12 : 0) -
      (c.tech === lastTech ? 2 : 0) +
      random()
    if (rank > best) {
      best = rank
      winner = c
    }
  }
  return winner.id
}

export function focusFor(c: Study) {
  if (/fp8/i.test(c.title))
    return 'Что удалось ускорить за счёт FP8? Сравни пропускную способность с задержкой одного запроса. Что ещё, кроме скорости, надо проверить при снижении точности?'
  if (c.tags.includes('recommender system') || c.tags.includes('search'))
    return 'Проследи путь от запроса до выдачи. Где можно сократить число кандидатов и как убедиться, что качество не упало?'
  if (c.tags.includes('fraud detection'))
    return 'Какова цена ложной тревоги и пропущенного случая? Когда системе становится известен правильный ответ?'
  if (c.tags.includes('demand forecasting'))
    return 'На какой горизонт нужен прогноз и какое решение он меняет? Какие признаки доступны именно в момент расчёта?'
  if (c.tech === 'RAG')
    return 'Как отличить ошибку поиска от ошибки генерации? Какими примерами ты проверил бы каждый этап отдельно?'
  if (c.tech === 'AI agents')
    return 'Какие решения доверены агенту, а где нужны проверки? Какую ошибку важно поймать до вызова инструмента?'
  if (c.tech === 'Generative AI & LLM')
    return 'Почему здесь понадобилась генеративная модель? С чем можно сравнить её по качеству, стоимости и задержке?'
  if (c.tech === 'CV')
    return 'Как получены изображения и разметка? Что изменится при другом освещении или новой камере?'
  if (c.tech === 'NLP')
    return 'Какие особенности текста важны для модели? Как проверить, что решение работает с новой лексикой?'
  return 'Какое решение меняет прогноз и чем измеряется его польза? Сравни выбранную архитектуру с самым простым вариантом без ML.'
}
