import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
function fixture() {
  const stream = (s: string) => `<< /Length ${s.length} >>\nstream\n${s}\nendstream`
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream(
      'BT /F1 21 Tf 40 732 Td (Masked attention) Tj 0 -45 Td /F1 14 Tf (PRIVATE article sentence) Tj ET',
    ),
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 7 0 R >>',
    stream('1 0 0 rg 10 450 250 340 re f 0 0 1 rg 300 450 250 340 re f'),
  ]
  let text = '%PDF-1.4\n',
    xref = 'xref\n0 8\n0000000000 65535 f \n'
  objs.forEach((v, i) => {
    xref += String(text.length).padStart(10, '0') + ' 00000 n \n'
    text += `${i + 1} 0 obj\n${v}\nendobj\n`
  })
  return text + xref + 'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n' + text.length + '\n%%EOF\n'
}
test('Mozilla PDF: local text layer, exact pins, region only, offline reopen and deletion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-pdfjs-')),
    file = join(dir, 'paper.pdf')
  writeFileSync(file, fixture())
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(6500)
    p.on('pageerror', (e) => console.log(e.message))
    p.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 250))
    })
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain, dialog }, f) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      const log = ((globalThis as any).answers = [] as any[])
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          log.push(d.messages[1].content)
          return {
            answer:
              typeof d.messages[1].content === 'string' && d.messages[1].content.includes('JSON')
                ? JSON.stringify([{ quote: 'Masked attention', title: 'Термин', body: 'Разбор маски' }])
                : 'Учебный пример',
          }
        }
        return orig(e, t, d)
      })
    }, file)
    const calls = () => app.evaluate(() => (globalThis as any).answers)
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('ML')
    await p.locator('dialog .primary').click()
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await click('Статьи предмета')
    await click('PDF или текст')
    const ready = p.locator('.pdf-sheet[data-current=true] .pdf-page[data-ready=true]')
    await ready.waitFor()
    expect(await calls()).toEqual([])
    await expect(ready.locator('.pdf-text')).toContainText('Masked attention')
    await expect(p.getByRole('button', { name: 'Объяснить', exact: true })).toHaveCount(0)
    await click('Страница 1')
    await click('Отметить важное')
    await expect(p.locator('.pin-card')).toContainText('Разбор маски')
    const bar = ready.locator('.pdf-highlight').first()
    await expect(bar).toBeVisible()
    const w = (await bar.boundingBox())!.width
    expect(w).toBeGreaterThan(80)
    await click('Увеличить PDF')
    await ready.waitFor()
    await expect.poll(async () => (await bar.boundingBox())?.width || 0).toBeGreaterThan(w * 1.2)
    const span = ready.locator('.pdf-text span').first()
    const bounds = (await span.boundingBox())!
    await p.mouse.move(bounds.x + 1, bounds.y + bounds.height / 2)
    await p.mouse.down()
    await p.mouse.move(bounds.x + bounds.width - 1, bounds.y + bounds.height / 2, { steps: 10 })
    await p.mouse.up()
    await expect(p.locator('.guide-scope')).toContainText('Masked attention')
    await click('Создать гайд')
    await expect(p.locator('.pin-card')).toHaveCount(2)
    expect(JSON.parse((await calls())[1]).quote).toBe('Masked attention')
    expect((await calls())[1]).not.toContain('PRIVATE')
    await click('Далее →')
    await ready.waitFor()
    await expect(ready.locator('.pdf-text')).toHaveText('')
    await click('Выделить область')
    const b = (await ready.boundingBox())!
    await p.mouse.move(b.x + 50, b.y + 48)
    await p.mouse.down()
    await p.mouse.move(b.x + 210, b.y + 168, { steps: 8 })
    await p.mouse.up()
    await expect(p.locator('.pdf-crop')).toBeVisible()
    expect((await calls()).length).toBe(2)
    await click('Объяснить')
    await expect(p.locator('.pin-card')).toHaveCount(1)
    const img = (await calls())[2]
    expect(img[1].type).toBe('input_image')
    expect(JSON.stringify(img)).not.toContain('PRIVATE')
    const stats = await p.evaluate(async (url) => {
      const i = new Image()
      i.src = url
      await i.decode()
      const c = document.createElement('canvas'),
        ctx = c.getContext('2d')!
      ctx.drawImage(i, 0, 0)
      return [i.width, i.height, ...ctx.getImageData(3, 3, 1, 1).data]
    }, img[1].image_url)
    expect(stats[0]).toBeLessThan(400)
    expect(stats[2]).toBeGreaterThan(240)
    expect(stats[4]).toBeLessThan(15)
    expect(readFileSync(file, 'utf8')).toBe(fixture())
    writeFileSync(file, 'changed')
    await p.reload()
    await click('ML')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await click('Читать · paper.pdf')
    await ready.waitFor()
    await expect(p.getByLabel('Страница PDF', { exact: true })).toHaveValue('1')
    await expect(ready.locator('.pdf-highlight')).toHaveCount(1)
    await click('Все пометки · 3')
    await p.locator('.pin-index button').first().click()
    await ready.waitFor()
    await expect(p.locator('.pin-card.current')).toContainText('Термин')
    await p.keyboard.press('Escape')
    await click('Статьи')
    await click('Разборы')
    await p.locator('.shelf-review').filter({ hasText: 'Стр. 2' }).first().click()
    await ready.waitFor()
    await expect(p.getByLabel('Страница PDF', { exact: true })).toHaveValue('1')
    await expect(p.locator('.pdf-crop')).toBeVisible()
    await expect(p.locator('.pin-card.current')).toContainText('Учебный пример')
    expect((await calls()).length).toBe(3)
    p.once('dialog', (d) => d.accept())
    await click('Сведения')
    await click('Убрать статью')
    await expect.poll(() => readdirSync(join(dir, 'article-pdfs'))).toEqual([])
    expect(readFileSync(file, 'utf8')).toBe('changed')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
