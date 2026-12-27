function duration(sec) {
  const n = Math.round(sec / 60)
  return `${Math.floor(n / 60)} ч ${n % 60} мин`
}
export function ouraLines(r) {
  const part = (name, value, format = (n) => String(n)) => (value == null ? '' : name + ' ' + format(value))
  const line = (values) => values.filter(Boolean).join(' · ')
  return [
    line([
      part('Сон', r.sleep, duration),
      part('оценка сна', r.sleepScore, (n) => n + '/100'),
      part('готовность', r.readiness, (n) => n + '/100'),
    ]),
    line([
      part('Глубокий', r.deep, duration),
      part('REM', r.rem, duration),
      part('эффективность', r.efficiency, (n) => n + '%'),
    ]),
    line([
      part('Средний HRV', r.hrv, (n) => n + ' мс'),
      part('мин. пульс', r.pulse, (n) => n + ' уд/мин'),
      part('отклонение температуры', r.temperature, (n) => (n > 0 ? '+' : '') + n + ' °C'),
    ]),
    r.activityDay &&
      line([
        'Активность за ' + r.activityDay,
        part('шагов:', r.steps),
        part('активных ккал:', r.calories),
        part('оценка', r.activity, (n) => n + '/100'),
      ]),
  ].filter(Boolean)
}

// Oura uses the same four bands for Sleep, Readiness and Activity scores:
// https://support.ouraring.com/hc/en-us/articles/360025589793-Readiness-Score
function band(score) {
  if (!Number.isInteger(score) || score < 0 || score > 100) return undefined
  return score >= 85 ? 3 : score >= 70 ? 2 : score >= 60 ? 1 : 0
}

// Compare like with like: previous main nights recorded by Oura only, not naps,
// manual diary entries, missing dates or the current night. Date keys are local days.
function difference(sleep, day, days) {
  if (!sleep || !day || !days) return ''
  const t = Date.parse(day + 'T00:00:00Z')
  if (!Number.isFinite(t)) return ''
  const nights = []
  for (let i = 1; i <= 7; i++) {
    const prior = new Date(t - i * 86400000).toISOString().slice(0, 10)
    const n = days[prior]?.oura?.sleep
    if (n > 0) nights.push(n)
  }
  if (nights.length < 4) return ''
  nights.sort((a, b) => a - b)
  const mid = Math.floor(nights.length / 2)
  const typical = (nights[mid] + nights[Math.floor((nights.length - 1) / 2)]) / 2
  const delta = sleep - typical
  if (Math.abs(delta) < 1800) return ''
  const minutes = Math.round(Math.abs(delta) / 300) * 5
  const diff = [minutes >= 60 && `${Math.floor(minutes / 60)} ч`, minutes % 60 && `${minutes % 60} мин`]
    .filter(Boolean)
    .join(' ')
  return ` — примерно на ${diff} ${delta > 0 ? 'дольше' : 'меньше'} обычного за последнюю неделю`
}

export function ouraBrief(r, day, days) {
  const sleep = band(r.sleepScore),
    ready = band(r.readiness),
    active = band(r.activity)
  const sentences = []
  const durationText = r.sleep
    ? `По данным кольца, ты спал ${duration(r.sleep)}${difference(r.sleep, day, days)}`
    : ''
  if (durationText) sentences.push(durationText + '.')
  const sleepText = ['Ночь прошла неважно', 'Сон был средним', 'Сон был хорошим', 'Сон был отличным'][sleep]
  const recovery = [
    'по оценке Oura, тебе ещё нужен отдых',
    'по оценке Oura, ты пока восстановился не полностью',
    'по оценке Oura, ты хорошо восстановился',
    'по оценке Oura, ты отлично восстановился',
  ][ready]
  if (sleepText && recovery) {
    if (sleep === ready && sleep >= 2)
      sentences.push(
        sleep === 3
          ? 'Oura оценила и сон, и восстановление на отлично.'
          : 'По оценке Oura, ты хорошо поспал и восстановился.',
      )
    else if (sleep >= 2 && ready < 2) sentences.push(`${sleepText}, но ${recovery}.`)
    else if (sleep < 2 && ready >= 2) sentences.push(`${sleepText}, зато ${recovery}.`)
    else sentences.push(`${sleepText}. ${recovery[0].toUpperCase() + recovery.slice(1)}.`)
  } else if (sleepText) sentences.push(sleepText + '.')
  else if (recovery) sentences.push(recovery[0].toUpperCase() + recovery.slice(1) + '.')

  // Activity is a separate score, not a cause assigned to today's readiness.
  const activity = ['низкая', 'средняя', 'хорошая', 'отличная'][active]
  if (r.activityDay && activity) sentences.push(`Оценка вчерашней активности — ${activity}.`)
  else if (!sentences.length && r.activityDay && r.steps != null)
    sentences.push(`Вчера кольцо насчитало ${r.steps.toLocaleString('ru-RU')} шагов.`)
  if (ready === 0) sentences.push('Если чувствуешь усталость, начни с лёгкого дела и сделай паузу.')
  else if (ready === 1 || (sleep < 2 && ready >= 2))
    sentences.push('Начни в спокойном темпе и посмотри, как себя чувствуешь.')
  else if (ready >= 2 && sleep >= 2 && active === undefined)
    sentences.push('Если чувствуешь себя бодро, можно начать со сложной задачи.')
  if (!sentences.length) return 'Для оценки сна и восстановления пока не хватает данных.'
  return sentences.join(' ')
}
