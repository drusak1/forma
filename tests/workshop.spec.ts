import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('uncluttered chat; labs match the graph topic, preserve drafts and do not call a model', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-workshop-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    await p.getByRole('button', { name: 'Пока только на Mac' }).click()
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).calls = 0
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'ask') {
          ;(globalThis as any).calls++
          return { error: 'unexpected' }
        }
        return orig(e, t, d)
      })
    })
    const state = () => p.evaluate(() => (window as any).forma.state('personal').value)
    await p.evaluate(() => {
      const s = crypto.randomUUID()
      ;(window as any).forma.state('personal', {
        version: 1,
        subjects: [
          {
            id: s,
            name: 'Примеры',
            steps: ['Градиентный спуск', 'Скользящее окно', 'Рекурсия', 'Польский язык'].map((title) => ({
              id: crypto.randomUUID(),
              title,
              track: 'Темы',
              done: false,
            })),
            source: '',
            goal: 'Practice',
            note: '',
            plans: [],
            rule: '',
          },
        ],
        chats: [
          {
            id: crypto.randomUUID(),
            date: '2026-01-02',
            subject: s,
            title: 'Пример',
            draft: 'Не потерять',
            messages: [{ role: 'assistant', content: 'Łódź jest piękna.' }],
          },
        ],
        due: [],
        entries: [],
        rule: '',
      })
    })
    await p.reload()
    await p.locator('.history').getByText('Пример', { exact: true }).click()
    const initial = await state()
    const press = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await expect(p.locator('.assistant .rich')).toContainText('Łódź')
    await expect(p.getByTitle('Стек рекурсии')).toHaveCount(0)
    await expect(p.getByTitle('Лаборатория')).toHaveCount(0)
    await expect(p.getByText('Практика по ответу', { exact: true })).toHaveCount(0)
    await press('Примеры')
    await press('Граф обучения')
    await press('4. Польский язык')
    await expect(p.locator('.topic-panel').getByText(/^Эксперимент ·/)).toHaveCount(0)
    await press('3. Рекурсия')
    await press('Эксперимент · Стек рекурсии')
    await press('Дальше')
    await expect(p.locator('.frames > div')).toHaveCount(2)
    await p.keyboard.press('Escape')
    await press('2. Скользящее окно')
    await press('Эксперимент · Скользящее окно')
    const panel = p.locator('.workbench'),
      click = (name: string) => panel.getByRole('button', { name, exact: true }).click()
    await expect(panel).not.toContainText('Градиентный спуск')
    for (let i = 0; i < 3; i++) await click('Следующий шаг')
    await expect(panel).toContainText('Назад не идём')
    await expect(panel).toContainText('максимум 2')
    await p.keyboard.press('Escape')
    await press('1. Градиентный спуск')
    await press('Эксперимент · Градиентный спуск')
    await click('Ближе к минимуму')
    await expect(panel.getByRole('img')).toBeVisible()
    await panel.getByRole('slider').first().fill('2.1')
    await expect(panel.getByRole('img')).toHaveCount(0)
    await click('Дальше от минимума')
    await expect(panel.getByRole('status')).toContainText('Верно')
    await p.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await press('Закрыть граф')
    await p.locator('.history').getByText('Пример', { exact: true }).click()
    await expect(p.getByLabel('Сообщение', { exact: true })).toHaveValue('Не потерять')
    expect(await state()).toEqual(initial)
    expect(await app.evaluate(() => (globalThis as any).calls)).toBe(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
