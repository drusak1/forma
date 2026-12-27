import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('profile: menu fits a small window, drill down, consent and keyboard return', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-profile-ui-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const button = (name: string) => p.getByRole('button', { name, exact: true }).first()
    const click = async (name: string) => button(name).click()
    const dialog = p.locator('dialog.profile-dialog'),
      body = dialog.locator('.profile-body')
    await click('Пока только на Mac')
    await button('Настройки профиля').waitFor()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(930, 660))
    await click('Настройки профиля')
    await expect(dialog).toHaveAccessibleName('Мой профиль')
    await expect(dialog.locator('[data-section]')).toHaveCount(5)
    await p.evaluate(() => document.fonts.ready)
    expect(await body.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true)
    await expect(button('Открыть демо-профиль')).toBeInViewport()
    for (const name of ['ChatGPT', 'Обучение', 'Obsidian', 'Резервные копии', 'Oura']) {
      await click(name)
      await expect(dialog).toHaveAccessibleName(name)
      if (name === 'ChatGPT') await expect(button('Войти через ChatGPT')).toBeVisible()
      if (name === 'Обучение') {
        await expect(dialog.getByRole('button', { name: 'Маршрут', exact: true })).toHaveCount(0)
        await expect(dialog.getByText(/сначала открой нужный предмет/)).toBeVisible()
        await dialog.getByText('Модели и уровень рассуждения').click()
        await body.evaluate((e) => (e.scrollTop = e.scrollHeight))
        await expect(button('Назад')).toBeInViewport()
      }
      if (name === 'Obsidian') await expect(button('Подключить папку Obsidian')).toBeVisible()
      if (name === 'Резервные копии') await expect(dialog.getByText('Версии на этом Mac')).toBeVisible()
      if (name === 'Oura') {
        await expect(p.getByLabel('Redirect URI')).toHaveValue('http://localhost:49173/oura/callback')
        await expect(p.getByLabel('Oura Client Secret')).toHaveAttribute('type', 'password')
        await expect(dialog.getByRole('checkbox')).not.toBeChecked()
        await p.getByLabel('Oura Client ID').fill('dummy')
        await p.getByLabel('Oura Client Secret').fill('test-only')
        await click('Войти через Oura')
        await expect(dialog.getByRole('checkbox')).toBeFocused()
      }
      expect(await body.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
      await click('Назад')
      await expect(button(name)).toBeFocused()
    }
    await click('Oura')
    await expect(p.getByLabel('Oura Client Secret')).toHaveValue('')
    await p.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await click('Настройки профиля')
    await expect(dialog).toHaveAccessibleName('Мой профиль')
    await click('Открыть демо-профиль')
    await button('Выйти из демо').waitFor()
    await click('Настройки профиля')
    await expect(dialog).toHaveAccessibleName('Демо-профиль')
    await expect(dialog.locator('[data-section=oura]')).toHaveCount(0)
    const reply = await p.evaluate(() => (window as any).forma.action('oura', { op: 'status' }))
    expect(reply.error).toBeTruthy()
    expect(reply.oura).toBeUndefined()
    await click('Закрыть')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('clean Mac: restore only after confirmation, year remembered across reload, account outside scroll', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-new-mac-')),
    out = mkdtempSync(join(tmpdir(), 'forma-transfer-')),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    const b = (name: string) => p.getByRole('button', { name, exact: true }).first(),
      click = async (name: string) => b(name).click()
    await click('Пока только на Mac')
    await b('Настройки профиля').waitFor()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(930, 660))
    await expect(b('Настройки профиля')).toBeInViewport({ ratio: 1 })
    await click('Настройки профиля')
    await click('Резервные копии')
    await app.evaluate(({ dialog, shell }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
      shell.showItemInFolder = () => {}
    }, out)
    await click('Создать копию с файлами')
    await expect(p.locator('dialog [role=status]')).toContainText('Копия создана')
    const { readdirSync } = await import('node:fs')
    const folder = join(
      out,
      readdirSync(out).find((n) => n.startsWith('Forma-'))!,
    )
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
      dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
    }, folder)
    await click('Открыть копию на новом Mac')
    await expect(b('Создать копию с файлами')).toBeEnabled()
    await expect(p.locator('dialog [role=status]')).toHaveCount(0)
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    })
    await click('Открыть копию на новом Mac')
    await expect(p.locator('dialog.profile-dialog')).toHaveCount(0)
    await click('Планы')
    await click('Следующий год')
    await p.getByLabel('Главная цель года').fill('Next year')
    await p.getByLabel('Главная цель года').blur()
    await p.reload()
    await click('Планы')
    await expect(p.getByLabel('Главная цель года')).toHaveValue('Next year')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})
