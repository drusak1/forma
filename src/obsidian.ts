import type { Step } from './domain.ts'
import type { VaultScan } from './platform.ts'
export const fileRoles = { theory: 'Теория', practice: 'Практика', solution: 'Решения' }
export type FileRole = keyof typeof fileRoles
const normalize = (value: string) =>
  value
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function roleForFile(name: string): FileRole {
  const words = normalize(name).split(' ')
  if (
    words.some((v) =>
      /^(solutions?|answers?|keys?|разбор\S*|решени\S*|ответ\S*|ключи|rozwiązani\S*|odpowiedzi)$/.test(v),
    )
  )
    return 'solution'
  if (
    words.some((v) =>
      /^(practice|problems?|exercises?|tasks?|homework|quiz|tests?|drills?|практик\S*|задани\S*|задач\S*|упражнени\S*|тесты?|дз|ćwiczeni\S*|zadani\S*)$/.test(
        v,
      ),
    )
  )
    return 'practice'
  return 'theory'
}
export function suggestFiles(scan: VaultScan, steps: Step[]) {
  // Only whole title matches. Don't guess based on a single shared word or the topic order.
  const titles = steps.map((s) => ({
    id: s.id,
    terms: [s.title, s.short || ''].map(normalize).filter((x) => x.length > 1),
  }))
  return scan.rows.map((row) => {
    const parts = row.name
      .replace(/\.[^.]+$/, '')
      .split('/')
      .reverse()
      .map(normalize)
    let step = ''
    for (const part of parts) {
      const exact = titles.filter((t) => t.terms.includes(part))
      const matches = exact.length
        ? exact
        : titles.filter((t) => t.terms.some((term) => ` ${part} `.includes(` ${term} `)))
      if (!matches.length) continue
      if (matches.length === 1) step = matches[0].id
      break
    }
    const attached = Object.keys(row.attached)
    if (!step && attached.length === 1) step = attached[0]
    return { ...row, step, role: roleForFile(row.name), checked: false }
  })
}
