import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('lab in a chat keeps the draft, does not call a model or award progress', async () => {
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
        subjects: [{ id: s, name: 'Язык', source: '', goal: 'Practice', note: '', plans: [], rule: '' }],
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
    await p.getByText('Практика по ответу', { exact: true }).click()
    const panel = p.locator('.workbench'),
      click = (name: string) => panel.getByRole('button', { name, exact: true }).click()
    await expect(panel.locator('.bench-sentence')).not.toContainText('Łódź')
    await panel.getByLabel('Пропущенное слово').fill('lodz')
    await click('Проверить слово')
    await expect(panel).toContainText('диакритику')
    await panel.getByLabel('Пропущенное слово').fill('Łódź')
    await click('Проверить слово')
    await expect(panel).toContainText('Верно')
    await click('Скользящее окно')
    for (let i = 0; i < 3; i++) await click('Следующий шаг')
    await expect(panel).toContainText('Назад не идём')
    await expect(panel).toContainText('максимум 2')
    await click('Градиентный спуск')
    await click('Ближе к минимуму')
    await expect(panel.getByRole('img')).toBeVisible()
    await panel.getByRole('slider').first().fill('2.1')
    await expect(panel.getByRole('img')).toHaveCount(0)
    await click('Дальше от минимума')
    await expect(panel.getByRole('status')).toContainText('Верно')
    await p.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(p.getByLabel('Сообщение', { exact: true })).toHaveValue('Не потерять')
    await p
      .locator('.assistant .rich p')
      .first()
      .evaluate((el) => {
        const range = document.createRange(),
          node = el.firstChild!
        range.setStart(node, 5)
        range.setEnd(node, 9)
        const sel = window.getSelection()!
        sel.removeAllRanges()
        sel.addRange(range)
      })
    await p.getByText('Практика по ответу', { exact: true }).click()
    await panel.locator('summary').click()
    await expect(panel.getByLabel('Текст упражнения')).toHaveValue('jest')
    await p.keyboard.press('Escape')
    expect(await state()).toEqual(initial)
    expect(await app.evaluate(() => (globalThis as any).calls)).toBe(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
