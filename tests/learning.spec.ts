import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('task boundary, separate reasoning, manual approval and subject memory survive restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-learning-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(4500)
    const click = async (name: string) =>
      page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 })
    await click('Пока только на Mac')
    await page.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).observers = []
      let n = 0
      const chat = { slug: 'chat', name: 'Chat', levels: ['high', 'low'] },
        sol = { slug: 'sol', name: 'Sol', effort: 'medium', levels: ['low', 'medium'] }
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [chat, sol], generator: sol }
        if (t === 'ask') {
          if (d.purpose === 'wrapup') return { answer: JSON.stringify({ outcome: 3, summary: 'OK' }) }
          if (d.purpose === 'observe') {
            ;(globalThis as any).observers.push([d.model, d.effort])
            return {
              answer: JSON.stringify({
                attempts: [
                  {
                    turn: 3,
                    task: 'Exercise',
                    skill: 'Linear scan',
                    axes: [1],
                    result: 2,
                    reason: 'used hint',
                    error: 'index',
                  },
                ],
                preference: { turn: 1, text: 'Сначала пример' },
              }),
            }
          }
          n++
          return {
            answer:
              n === 1
                ? 'Сравни соседей.\n<!--forma-task: Exercise-->'
                : `Верно.\n<!--forma-progress>{"completedTurns":[${2 * n - 1}]}</forma-progress>`,
          }
        }
        return orig(e, t, d)
      })
    })
    const count = () => app.evaluate(() => (globalThis as any).observers)
    await page.reload()
    await click('Настройки профиля')
    await click('Обучение')
    await page.getByLabel('Когда анализировать практику').selectOption('task')
    await page.getByText('Модели и уровень рассуждения').click()
    await page.getByLabel('Рассуждение · Наблюдатель').selectOption('low')
    await click('Закрыть')
    await click('Создать предмет')
    await page.locator('[name=goal]').fill('Алгоритмы')
    await page.locator('dialog .primary').click()
    await click('Начать занятие')
    const send = async (text: string) => {
      await page.getByLabel('Сообщение').fill(text)
      await page.getByTitle('Отправить', { exact: true }).click()
    }
    await send('Всегда начинай с примера')
    await expect(page.locator('.assistant')).toHaveCount(1)
    expect(await count()).toHaveLength(0)
    await send('Сравнить на одном проходе')
    await expect.poll(count).toEqual([['sol', 'low']])
    await expect(page.locator('.messages')).not.toContainText('completedTurns')
    await expect(page.locator('.messages')).not.toContainText('forma-progress')
    await page.getByTitle('Пауза', { exact: true }).click()
    await click('Алгоритмы')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Практика', exact: true })
      .click()
    await expect(page.locator('.practice')).toContainText('Linear scan')
    await click('Память · 1')
    await expect(page.locator('.practice')).toContainText('Нет правил предмета')
    await click('Для предмета')
    await expect(page.locator('.practice')).not.toContainText('Нет правил предмета')
    await click('Попытки')
    await page.locator('.practice-list button').first().click()
    await click('Исправить')
    await page.getByRole('dialog').locator('select[name=result]').selectOption('3')
    await click('Сохранить исправление')
    await click('Повторить анализ')
    await expect.poll(count).toHaveLength(2)
    await expect(page.locator('.practice-list button')).toHaveCount(1)
    await expect(page.locator('.practice-list')).toContainText('Самостоятельно')
    await page.reload()
    await click('Алгоритмы')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Практика', exact: true })
      .click()
    await expect(page.getByLabel('Linear scan · Применение · Самостоятельно')).toBeVisible()
    await click('Настройки профиля')
    await click('Обучение')
    await page.getByLabel('Когда анализировать практику').selectOption('lesson')
    await click('Закрыть')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Занятия', exact: true })
      .click()
    await click('Продолжить')
    await send('Ещё одно верное решение')
    await expect(page.locator('.assistant')).toHaveCount(3)
    expect(await count()).toHaveLength(2)
    await click('Завершить')
    await click('Сохранить итог')
    await expect.poll(count).toHaveLength(3)
    await expect(page.locator('.practice')).toContainText('Попыток: 1')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
