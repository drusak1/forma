import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('interview: strict prompts, recovery, cited feedback retry, clean replay and guided language practice', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-interview-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).calls = []
      let first = true
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          ;(globalThis as any).calls.push(d)
          if (d.purpose !== 'wrapup') return { answer: '2\nSOLUTION_LEAK' }
          if (first) {
            first = false
            return { answer: '{}' }
          }
          return {
            answer: JSON.stringify({
              summary: 'Итог по двум ответам',
              next: ['Граничные случаи'],
              feedback: [
                { number: 1, quote: 'Повторы', strength: 'Уточнение', improve: 'Больше примеров' },
                { number: 2, quote: 'lookup', strength: 'Словарь', improve: 'Проверить наличие' },
              ],
            }),
          }
        }
        return orig(e, t, d)
      })
    })
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Coding')
    await p.locator('dialog .primary').click()
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Практика', exact: true })
      .click()
    await click('Новое интервью')
    await p.getByLabel('ИИ выбирает уточнения').check()
    await click('Начать попытку')
    const room = p.locator('.mock-room'),
      draft = p.getByLabel('Ответ кандидата')
    await expect(room).toContainText('Вопрос 1 из 3')
    await expect(room).not.toContainText('Открыть подсказку')
    await expect(p.locator('.lesson-rail')).toHaveCount(0)
    await draft.fill('Повторы разрешены?')
    await p.getByTitle('Пауза').click()
    await p.reload()
    await p.locator('.history button').first().click()
    await expect(draft).toHaveValue('Повторы разрешены?')
    await click('Продолжить попытку')
    await click('Ответить')
    await expect(room).toContainText('Вопрос 2 из 3')
    await expect(room).not.toContainText('SOLUTION_LEAK')
    await expect(room).not.toContainText('Самопроверка')
    await draft.fill('lookup = {}\n# incomplete')
    await click('Ответить')
    await expect(room).toContainText('Вопрос 3 из 3')
    await click('Пропустить')
    await expect(room).toContainText('Ответов: 2 из 3')
    await expect(p.locator('.timer')).toHaveCount(0)
    await click('Получить разбор ИИ')
    await expect(p.getByRole('alert')).toContainText('Не удалось сверить')
    await click('Получить разбор ИИ')
    await expect(room).toContainText('Итог по двум ответам')
    await expect(room).toContainText('Граничные случаи')
    await expect(room.locator('blockquote')).toHaveCount(2)
    await p.reload()
    await p.locator('.history button').first().click()
    await expect(room).toContainText('Итог по двум ответам')
    await click('Повторить без подсказок')
    await expect(room).toContainText('Вопрос 1 из 3')
    await expect(room).not.toContainText('lookup')
    await expect(draft).toHaveValue('')
    await click('Завершить досрочно')
    await click('Завершить и открыть разбор')
    await expect(room).not.toContainText('Получить разбор ИИ')
    await click('К предмету')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Практика', exact: true })
      .click()
    await click('Новое интервью')
    await p.getByLabel('Направление').selectOption('language')
    await p.getByLabel('Условия попытки').selectOption('training')
    await click('Начать попытку')
    await click('Открыть подсказку')
    await expect(room).toContainText('Chciałbym')
    await draft.fill('Dzień dobry')
    await click('Завершить досрочно')
    await click('Завершить и открыть разбор')
    await expect(room).toContainText('Подсказок: 1')
    await expect(room).toContainText('Dzień dobry')
    const calls = await app.evaluate(() => (globalThis as any).calls)
    expect(calls).toHaveLength(4)
    expect(calls.every((v: any) => !v.materialSubject)).toBe(true)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
