import { test, expect, _electron as electron } from '@playwright/test'
import { realpathSync, mkdtempSync, writeFileSync, rmSync, mkdirSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
function fixture() {
  const s = 'BT /F1 14 Tf 50 700 Td (Test reading) Tj ET',
    objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${s.length} >>\nstream\n${s}\nendstream`,
    ]
  let t = '%PDF-1.4\n',
    x = 'xref\n0 6\n0000000000 65535 f \n'
  objects.forEach((v, i) => {
    x += String(t.length).padStart(10, '0') + ' 00000 n \n'
    t += `${i + 1} 0 obj\n${v}\nendobj\n`
  })
  return t + x + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + t.length + '\n%%EOF\n'
}
test('Forma assistant: explicit proposals, homework attachment, schedule and read-only repeated sync', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-bot-'))),
    source = join(dir, 'Books'),
    hw = join(dir, 'exercises.txt')
  mkdirSync(source)
  writeFileSync(hw, 'PRIVATE homework text')
  writeFileSync(join(source, 'Sample.pdf'), fixture())
  copyFileSync(join(source, 'Sample.pdf'), join(source, 'Other.pdf'))
  writeFileSync(join(source, 'catalog.md'), '✅ [Paper](https://arxiv.org/abs/1706.03762)')
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    p.on('pageerror', (e) => console.log(e.message))
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Алгоритмы')
    await p.locator('dialog .primary').click()
    await app.evaluate(
      ({ ipcMain, dialog }, d) => {
        dialog.showOpenDialog = async (_w: any, opts: any) => ({
          canceled: false,
          filePaths: [opts.properties.includes('openDirectory') ? d.source : d.hw],
        })
        const old = (ipcMain as any)._invokeHandlers.get('action')
        ipcMain.removeHandler('action')
        ;(globalThis as any).botCalls = []
        ipcMain.handle('action', (e, t, d) => {
          if (t === 'status') return { connected: true }
          if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
          if (t === 'ask') {
            ;(globalThis as any).botCalls.push(d.messages)
            return { answer: '{"type":"homework","text":"Упражнение 7"}' }
          }
          return old(e, t, d)
        })
      },
      { source, hw },
    )
    const db = () => p.evaluate(() => (window as any).forma.state('personal').value)
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    const input = p.getByLabel('Сообщение ассистенту')
    const send = async (t: string) => {
      await input.fill(t)
      await input.press('Enter')
    }
    await send('Хочу изучать алго 4 раза в неделю по 30 минут')
    await expect(p.getByText('Сохранить в календарь')).toBeEnabled()
    expect((await db()).schedules || []).toHaveLength(0)
    await send('лучше по 35 минут')
    await expect(p.getByLabel('Минут', { exact: true })).toHaveValue('35')
    await click('Сохранить в календарь')
    const weeks = (await db()).schedules
    expect(weeks).toHaveLength(4)
    expect(
      weeks.every((w: any) => w.slots.length === 4 && w.slots.every((t: any) => t.minutes === 35)),
    ).toBeTruthy()
    await send('Добавь ДЗ 1-2-3-4')
    await click('Материалы домашки')
    await expect(p.getByText('exercises.txt ×')).toBeVisible()
    await click('Добавить домашку')
    const [task] = (await db()).subjects[0].homework
    expect(task.items).toHaveLength(4)
    expect(task.files[0].name).toBe('exercises.txt')
    await send('синк Obsidian')
    await p.getByLabel('Включить HTTPS-ссылки из Markdown').check()
    await click('Выбрать папку')
    await expect(p.getByText(/Новых: 2/)).toBeVisible()
    expect((await db()).readerBooks || []).toHaveLength(0)
    await click('Выбрать найденные · 2')
    await click('Добавить · книг 1, статей 1')
    await expect(p.getByText(/Добавил книг: 1/)).toBeVisible()
    await p.reload()
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    await send('обнови книги в обсидиане')
    await p.getByLabel('Включить HTTPS-ссылки из Markdown').check()
    await click('Проверить «Books»')
    await expect(p.getByText(/Новых: 0/)).toBeVisible()
    const data = await db()
    expect(data.looseArticles[0].finished).toBe(true)
    expect(data.readerBooks).toHaveLength(1)
    expect(data.subjects[0].homework).toHaveLength(1)
    expect(await app.evaluate(() => (globalThis as any).botCalls)).toEqual([])
    await p.getByLabel(/Разобрать с ИИ/).check()
    await send('синк Obsidian file:///private/FakeVault')
    await expect(p.getByText('Выбрать папку')).toBeVisible()
    await send('репетитор просил седьмое упражнение')
    await expect(p.locator('.bot-panel textarea')).toHaveValue('Упражнение 7')
    const calls = await app.evaluate(() => (globalThis as any).botCalls)
    expect(calls).toHaveLength(1)
    expect(JSON.stringify(calls)).not.toMatch(/FakeVault|PRIVATE|exercises.txt|Sample.pdf/)
    await click('Отменить предложение')
    expect((await db()).subjects[0].homework).toHaveLength(1)
    await p.getByLabel(/Разобрать с ИИ/).uncheck()
    await p.getByLabel('Выполнять сразу', { exact: true }).check()
    writeFileSync(join(source, 'extra.md'), '[Test](https://example.org/paper)')
    await send('синк Obsidian со ссылками')
    await expect(p.getByText('Books: добавил книг 0, статей и ссылок 1.', { exact: false })).toBeVisible()
    expect((await db()).looseArticles.length).toBe(2)
    await click('Отменить последнее действие')
    expect((await db()).looseArticles.length).toBe(1)
    expect((await db()).readerBooks.length).toBe(1)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('opt in to immediate execution, reopen, cancel once and preserve permission boundaries', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-direct-'))),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Алгоритмы')
    await p.locator('dialog .primary').click()
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    const auto = p.getByLabel('Выполнять сразу', { exact: true })
    await expect(auto).not.toBeChecked()
    await auto.check()
    const db = () => p.evaluate(() => (window as any).forma.state('personal').value)
    const send = async (t: string) => {
      const box = p.getByLabel('Сообщение ассистенту')
      await box.fill(t)
      await box.press('Enter')
    }
    await send('Добавь по алго ДЗ 1-2-3-4')
    await expect(p.getByText(/добавил ДЗ · 4/)).toBeVisible()
    expect((await db()).subjects[0].homework[0].items).toHaveLength(4)
    await click('Закрыть')
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    await expect(p.getByText('Добавь по алго ДЗ 1-2-3-4')).toHaveCount(0)
    await expect(p.getByText(/добавил ДЗ · 4/)).toHaveCount(0)
    await click('Отменить последнее действие')
    expect((await db()).subjects[0].homework || []).toHaveLength(0)
    await p.reload()
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    await expect(auto).toBeChecked()
    await send('Хочу изучать алго 4 раза в неделю по 30 минут')
    await expect(p.getByText(/добавил занятий 16/)).toBeVisible()
    expect((await db()).schedules).toHaveLength(4)
    await send('отмени')
    expect((await db()).schedules || []).toHaveLength(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('a subject inflection and a new command never reuse a stale practice sheet', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-subjects-'))),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Математика · ШАД')
    await p.locator('dialog .primary').click()
    await p.getByRole('button', { name: 'Математика · ШАД', exact: true }).first().waitFor()
    await p.evaluate(() => {
      const f = (window as any).forma
      const d = f.state('personal').value
      d.subjects.push({ ...d.subjects[0], name: 'Польский', id: crypto.randomUUID() })
      f.state('personal', d)
    })
    await p.reload()
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    const q = p.getByLabel('Сообщение ассистенту')
    const send = async (v: string) => {
      await q.fill(v)
      await q.press('Enter')
    }
    await send('Добавь PDF из уроков 3-4 по математике как ДЗ на завтра')
    const selected = p.locator('.bot-panel select').first().locator('option:checked')
    await expect(selected).toHaveText('Математика · ШАД')
    await send('Добавь по польскому ДЗ 1-2-3-4')
    await expect(selected).toHaveText('Польский')
    await expect(p.locator('.bot-panel textarea')).toHaveValue(/Задание 4/)
    await expect(p.locator('.bot-panel input[type=date]')).toHaveValue('')
    await expect(p.getByText('Материалы уроков', { exact: true })).toHaveCount(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
