import { test, expect, _electron as electron } from '@playwright/test'
import { realpathSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('typing: one save per burst, flush on reload and blur; Enter includes the newest character', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-typing-')))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    await p.context().setOffline(true)
    const click = async (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('Посмотреть пример').click()
    await click('Продолжить')
    await p.getByTitle('Пауза', { exact: true }).first().click()
    await app.evaluate(({ ipcMain }) => {
      let count = 0
      ipcMain.prependListener('state', (_e, k, payload) => {
        if (k === 'demo' && payload) count++
      })
      Object.assign(globalThis, { countWrites: () => count })
    })
    const count = () =>
      app.evaluate(() => (globalThis as typeof globalThis & { countWrites: () => number }).countWrites())
    const box = p.getByLabel('Сообщение', { exact: true })
    const text = 'абвгд1234567890'
    await box.evaluate((el, v) => {
      ;(el as HTMLTextAreaElement).focus()
      ;(el as HTMLTextAreaElement).select()
      for (const char of v) document.execCommand('insertText', false, char)
    }, text)
    await expect(box).toHaveValue(text)
    expect(await count()).toBe(0)
    await expect.poll(count).toBe(1)
    await box.fill('новый текст')
    await p.reload()
    await click('Продолжить')
    await expect(box).toHaveValue('новый текст')
    await box.evaluate((el) => {
      const t = el as HTMLTextAreaElement
      t.setSelectionRange(t.value.length, t.value.length)
    })
    await box.press('Shift+Enter')
    await p.keyboard.insertText('строка 2!')
    await box.blur()
    await expect(box).toHaveValue('новый текст\nстрока 2!')
    await box.fill('сообщение сразу!')
    await box.press('Enter')
    await expect(box).toHaveValue('')
    await expect(p.getByText('сообщение сразу!', { exact: true }).first()).toBeVisible()
    await p.waitForTimeout(700)
    await expect(box).toHaveValue('')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
