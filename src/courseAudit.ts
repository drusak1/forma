export type Audit = {
  sources: {
    source: string
    name: string
    attached: number[]
    assigned: { lessons: number[]; numbers: number[] | null; done: boolean; due?: string }[]
    duplicates: number[]
    extra?: number[]
    missing?: number[]
    count: number
    recognized?: number
    uncertain?: boolean
    unavailable?: boolean
  }[]
  theory: [number, string][]
  empty: number[]
  unlinked: { lessons: number[]; text?: string; unavailable?: string; done?: boolean }[]
}
export function auditText(a: Audit, detail = false) {
  const rows = a.sources,
    checked = rows.filter((r) => r.recognized !== undefined),
    assigned = rows.filter((r) => r.assigned.length)
  const sum = (f: (r: Audit['sources'][number]) => number) => rows.reduce((s, r) => s + f(r), 0)
  const lines = [
    `По данным Forma: ${assigned.length} файлов с ДЗ · ${sum((r) => r.count)} пар «файл + номер» · повторов номеров внутри файла: ${sum((r) => r.duplicates.length)}.`,
    checked.length
      ? `Проверено по нумерации PDF: ${checked.length} из ${assigned.length} файлов. В проверенных: не назначено ${sum((r) => r.missing?.length || 0)}, вне нумерации ${sum((r) => r.extra?.length || 0)}.`
      : 'Содержимое PDF не подтверждено. По карточкам нельзя установить пропуски в листке.',
    a.empty.length ? 'Без привязанной практики и ДЗ: уроки ' + a.empty.join(', ') + '.' : '',
  ]
  for (const r of rows) {
    const issues = [
      r.unavailable ? 'файл недоступен' : '',
      r.uncertain ? 'неоднозначная нумерация' : '',
      r.duplicates.length ? 'повторы: ' + r.duplicates.join(', ') : '',
      r.extra?.length ? 'вне листка: ' + r.extra.join(', ') : '',
      r.missing?.length ? 'вне назначений: ' + r.missing.join(', ') : '',
    ].filter(Boolean)
    if (detail || issues.length)
      lines.push(
        `${r.source} · ${r.name} — ` +
          [
            ...issues,
            ...(detail
              ? r.assigned.map(
                  (t) => `ур. ${t.lessons.join(', ') || '—'}: ${t.numbers?.join(', ') || 'без номеров'}`,
                )
              : []),
          ].join('; '),
      )
  }
  if (a.unlinked.some((r) => r.unavailable)) lines.push('Есть карточки без доступной ссылки на файл.')
  return lines.filter(Boolean).join('\n')
}
