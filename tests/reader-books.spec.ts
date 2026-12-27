import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
function book(tree: boolean) {
  const count = 500,
    groups = tree ? 10 : 0,
    first = groups + 5,
    refs = (start: number, n: number, step = 1) =>
      Array.from({ length: n }, (_, i) => `${start + i * step} 0 R`).join(' '),
    objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${tree ? refs(5, groups) : refs(first, count, 2)}] /Count ${count} >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Title (Test textbook) /Author (Test author) >>',
    ]
  for (let i = 0; i < groups; i++)
    objects.push(`<< /Type /Pages /Parent 2 0 R /Count 50 /Kids [${refs(first + i * 100, 50, 2)}] >>`)
  for (let i = 1; i <= count; i++) {
    const draw = `BT /F1 20 Tf 40 732 Td (Page ${i} - example) Tj ET\n%${' '.repeat(27000)}`
    objects.push(
      `<< /Type /Page /Parent ${tree ? 5 + Math.floor((i - 1) / 50) : 2} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${i * 2 + 4 + groups} 0 R >>`,
      `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
    )
  }
  let text = '%PDF-1.4\n',
    xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  objects.forEach((v, i) => {
    xref += String(text.length).padStart(10, '0') + ' 00000 n \n'
    text += `${i + 1} 0 obj\n${v}\nendobj\n`
  })
  return (
    text +
    xref +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n` +
    text.length +
    '\n%%EOF\n'
  )
}
for (const tree of [true, false])
  test(`Books: 500 pages (${tree ? 'tree' : 'flat'}), range transport, return to explanation`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'forma-reading-books-')),
      file = join(dir, 'paper.pdf'),
      pdf = book(tree)
    expect(pdf.length).toBeGreaterThan(12 * 1024 * 1024)
    writeFileSync(file, pdf)
    const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
    try {
      const p = await app.firstWindow()
      p.setDefaultTimeout(7500)
      p.on('pageerror', (e) => console.log(e.message))
      const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
      await click('Пока только на Mac')
      await p.getByText('С чего начнём?').waitFor()
      await app.evaluate(({ ipcMain, dialog }, f) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
        const orig = (ipcMain as any)._invokeHandlers.get('action')
        ipcMain.removeHandler('action')
        const log = ((globalThis as any).bookLog = { answers: [] as string[], chunks: [] as number[] })
        ipcMain.handle('action', (e, t, d) => {
          if (t === 'status') return { connected: true }
          if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
          if (t === 'ask') {
            log.answers.push(d.messages[1].content)
            return { answer: 'Пояснение по странице' }
          }
          if (t === 'reader-book' && d.op === 'range') log.chunks.push(d.end - d.begin)
          return orig(e, t, d)
        })
      }, file)
      const log = () => app.evaluate(() => (globalThis as any).bookLog)
      await p.reload()
      await click('Книги')
      await click('Добавить книгу')
      await click('Выбрать PDF')
      const ready = p.locator('.pdf-sheet[data-current=true] .pdf-page[data-ready=true]')
      await ready.waitFor()
      await expect(p.locator('.reader h2')).toHaveText('Test textbook')
      await expect(p.locator('.reader')).toContainText('Test author')
      const input = p.getByLabel('Страница книги', { exact: true })
      await input.fill('427')
      await input.press('Enter')
      await expect(ready.locator('.pdf-text')).toContainText('Page 427')
      const { chunks, answers } = await log()
      expect(answers).toEqual([])
      expect(chunks.length).toBeGreaterThan(0)
      expect(Math.max(...chunks)).toBeLessThanOrEqual(1024 * 1024)
      const received = chunks.reduce((n: number, x: number) => n + x, 0)
      console.log({ tree, received, size: pdf.length })
      expect(received).toBeLessThanOrEqual(pdf.length)
      if (tree) expect(received).toBeLessThan(pdf.length / 2)
      await click('Страница 427')
      await click('Объяснить')
      await expect(p.locator('.pin-card')).toContainText('Пояснение по странице')
      expect(JSON.parse((await log()).answers[0]).quote.trim()).toBe('Page 427 - example')
      await click('Свернуть все')
      const flow = p.locator('.pdf-scroll')
      await flow.hover()
      const distance = await ready.evaluate((el) => el.clientHeight + 16)
      for (const delta of [distance, -distance, distance]) {
        await p.mouse.wheel(0, delta)
        const n = delta > 0 ? 428 : 427
        await expect(input).toHaveValue(String(n))
        await expect(ready.locator('.pdf-text')).toContainText('Page ' + n)
        await expect(p.getByRole('button', { name: 'Объяснить', exact: true })).toHaveCount(0)
        expect(await p.locator('.pdf-stack canvas').count()).toBeLessThan(7)
      }
      await click('К книгам')
      await click('Статьи')
      await expect(p.locator('.shelf-item')).toHaveCount(0)
      rmSync(file)
      await p.reload()
      await click('Книги')
      await click('Читаю')
      await click('Продолжить')
      await ready.waitFor()
      await expect(input).toHaveValue('428')
      await click('К книгам')
      await click('Разборы')
      await p.locator('.shelf-review').click()
      await ready.waitFor()
      await expect(input).toHaveValue('427')
      await expect(p.locator('.pin-card.current')).toContainText('Пояснение по странице')
      expect((await log()).answers.length).toBe(1)
      await click('К книгам')
      await click('Все')
      await p.locator('.shelf-item').getByRole('button', { name: 'Прочитано' }).click()
      await click('Прочитано')
      await click('Открыть')
      await ready.waitFor()
      p.once('dialog', (d) => d.accept())
      await click('Сведения')
      await click('Убрать книгу')
      await expect.poll(() => readdirSync(join(dir, 'reader-books'))).toEqual([])
    } finally {
      await app.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
