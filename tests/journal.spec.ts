import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
test('journal: a single routine, progress, notes, goals and history survive reload', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-journal-')),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    const button = (name: string) => p.getByRole('button', { name, exact: true })
    await button('Пока только на Mac').click()
    await p.getByText('С чего начнём?').waitFor()
    await button('Дневник').click()
    await p.getByLabel('Дневник', { exact: true }).fill('проверка 123')
    await expect(button('Привычка и цели')).toHaveCount(0)
    await expect(p.getByText('Сохранено на этом Mac')).toBeVisible()
    await button('Выбрать привычку в «Планах» →').click()
    await button('Своя привычка').click()
    await p.locator('[name=cue]').fill('После кофе')
    await p.locator('[name=minimum]').fill('Открываю задачу')
    await p.locator('[name=minutes]').fill('10')
    await button('Начать сегодня · 28 дней').click()
    await button('Год').click()
    await p.getByLabel('Главная цель года').fill('Одно дело')
    await button('Нагрузка').click()
    await expect(p.getByText('Учебная нагрузка · текущая неделя')).toBeVisible()
    await button('Дневник').click()
    await expect(p.locator('.jr-grid button')).toHaveCount(28)
    await button('День').click()
    await button('Минимум').click()
    await expect(button('Минимум')).toHaveAttribute('aria-pressed', 'true')
    await p.reload()
    await button('Дневник').click()
    await expect(button('Минимум')).toHaveAttribute('aria-pressed', 'true')
    await expect(p.getByLabel('Дневник', { exact: true })).toHaveValue('проверка 123')
    await button('Планы').click()
    await expect(p.getByLabel('Главная цель года')).toHaveValue('Одно дело')
    await button('Привычки').click()
    await expect(button('Начать сегодня · 28 дней')).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
