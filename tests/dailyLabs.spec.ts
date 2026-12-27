import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('daily lab: one task a day, private notes, progress across midnight and reload, no homework', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-lab-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(6000)
    await app.evaluate(({ ipcMain }) => {
      const old = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).requests = []
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          ;(globalThis as any).requests.push(d)
          return { answer: 'Проверь первый замер.' }
        }
        if (t === 'link') return {}
        return old(e, t, d)
      })
    })
    await p.getByRole('button', { name: 'Пока только на Mac' }).click()
    await p.getByText('С чего начнём?').waitFor()
    const state = (key: string) => p.evaluate((k) => (window as any).forma.state(k).value, key)
    const start = p.locator('.daily-start'),
      body = p.locator('.daily-body'),
      checks = body.getByRole('checkbox')
    await expect(start).toBeVisible()
    const snapshot = await state('personal')
    const journal = await state('dailyLabs')
    const [day] = Object.keys(journal)
    expect(Object.keys(journal)).toHaveLength(1)
    const current = journal[day]
    expect(
      await p.evaluate((v) => (window as any).forma.state('dailyLabs', v).error, {
        ...current,
        id: 'replacement',
      }),
    ).toBe(true)
    expect(
      await p.evaluate((v) => (window as any).forma.state('dailyLabs', v).error, {
        ...current,
        checked: [0, 0],
      }),
    ).toBe(true)
    await start.click()
    await expect(checks).toHaveCount(3)
    const title = await body.locator('h3').innerText()
    expect(await app.evaluate(() => (globalThis as any).requests)).toHaveLength(0)
    await checks.first().check()
    await body.locator('textarea').fill('MY_LOCAL_NOTE')
    await p.getByRole('button', { name: 'Подсказка ИИ · шаг 2' }).click()
    await expect(body).toContainText('Проверь первый замер.')
    const calls = await app.evaluate(() => (globalThis as any).requests)
    expect(calls).toHaveLength(1)
    expect(JSON.stringify(calls)).not.toContain('MY_LOCAL_NOTE')
    expect(JSON.parse(calls[0].messages[1].content).step).toBe(2)
    await body.locator('textarea').fill('private result')
    await p.reload()
    await start.click()
    await expect(body.locator('h3')).toHaveText(title)
    await expect(checks.first()).toBeChecked()
    await expect(body.locator('textarea')).toHaveValue('private result')
    await p.evaluate(() => {
      const t = Date.now() + 86400000
      Date.now = () => t
    })
    await expect(body.getByRole('combobox')).toBeVisible()
    await expect(body.locator('h3')).toHaveText(title)
    await checks.nth(1).check()
    await checks.last().check()
    await expect(body).toContainText('Готово')
    await body.getByRole('combobox').selectOption({ index: 0 })
    await expect(body.locator('h3')).not.toHaveText(title)
    await expect(body.locator('textarea')).toHaveValue('')
    await expect(body.locator('input:checked')).toHaveCount(0)
    await body.getByRole('combobox').selectOption(day)
    await expect(body.locator('input:checked')).toHaveCount(3)
    await checks.last().uncheck()
    await expect(body).toContainText('Шагов: 2 из 3')
    expect(await state('personal')).toEqual(snapshot)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
