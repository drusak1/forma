import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Sunday catch-up, persistence, corrections, trash and archives in an isolated profile', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-sunday-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    const click = async (name: string) =>
      page.getByRole('button', { name, exact: true }).first().click({ timeout: 3500 })
    await click('Пока только на Mac')
    await page.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).count = 0
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'test', name: 'Test' }] }
        if (t === 'ask') {
          if (d.messages[0].content.includes('Составь итог занятия'))
            return { answer: JSON.stringify({ outcome: 2, summary: 'Нужен контрпример' }) }
          if (d.messages[1].content.includes('Ошибка на границе')) {
            ;(globalThis as any).count++
            return { answer: '**Повтори границы окна**' }
          }
          return { error: 'Нет данных' }
        }
        return orig(e, t, d)
      })
    })
    await page.evaluate(() => {
      const api = (window as any).forma,
        day = new Date()
      day.setDate(
        day.getDate() - ((day.getDay() + 6) % 7) - (day.getDay() === 0 && day.getHours() >= 20 ? 0 : 7),
      )
      const date = day.toLocaleDateString('sv-SE'),
        s = crypto.randomUUID(),
        id = crypto.randomUUID(),
        at = +day
      const state = {
        version: 1,
        subjects: [
          {
            id: s,
            name: 'Курс',
            rule: '',
            note: '',
            goal: 'Практика',
            source: '',
            plans: [],
            readings: [{ id: crypto.randomUUID(), kind: 'summary', body: 'Сравнение', title: 'Пример', at }],
          },
        ],
        chats: [
          {
            id,
            subject: s,
            date,
            title: 'Окно',
            draft: '',
            summary: 'Ошибка на границе',
            outcome: 0,
            messages: [
              { role: 'user', content: 'Ответ', at },
              { role: 'assistant', content: 'Проверим', at },
            ],
          },
        ],
        entries: [],
        due: [],
        rule: '',
      }
      api.state('personal', state)
      api.state('weeklyAuto', true)
    })
    await page.reload()
    await expect(page.locator('.weekly strong')).toHaveText('Повтори границы окна')
    await page.reload()
    await expect(page.locator('.weekly strong')).toHaveText('Повтори границы окна')
    await expect(page.getByText('Подключить ChatGPT')).toHaveCount(0)
    expect(await app.evaluate(() => (globalThis as any).count)).toBe(1)
    await click('Окно')
    await click('Исправить оценку')
    await click('Переоценить с ИИ')
    await expect(page.locator('dialog textarea')).toHaveValue('Нужен контрпример')
    await click('Сохранить оценку')
    await expect(page.locator('.messages')).toContainText('С опорой')
    await click('Курс')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await expect(page.locator('.library .listitem')).toHaveCount(1)
    await page.getByTitle('Управление конспектом').click()
    await page.locator('dialog input').fill('Новая глава')
    await click('Переименовать')
    await expect(page.locator('.library')).toContainText('Новая глава')
    await page.getByTitle('Управление конспектом').click()
    await click('Восстановить')
    await expect(page.locator('.library')).toContainText('Пример')
    page.on('dialog', (d) => d.accept())
    await page.getByTitle('Управление конспектом').click()
    await click('В Корзину')
    await page.getByText('Корзина · 1').click()
    await click('Вернуть')
    await expect(page.locator('.library .listitem')).toHaveCount(1)
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'История', exact: true })
      .click()
    await page.getByTitle('Управление чатом').click()
    await click('В архив')
    await click('Архив занятий · 1')
    await page.getByTitle('Управление чатом').click()
    await click('Вернуть из архива')
    await page.getByTitle('Управление предметом').click()
    await click('Архивировать предмет')
    await page.getByText('Архив предметов').click()
    await click('Курс')
    await click('Вернуть из архива')
    await expect(page.locator('.library')).toContainText('Пример')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
