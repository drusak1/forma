import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
test('Obsidian: review one diary field, cancel, confirm, restart, and opt in to a local map', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'forma-review-'))),
    vault = realpathSync(mkdtempSync(join(tmpdir(), 'forma-notes-')))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: root } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    await p.context().setOffline(true)
    const button = (name: string) => p.getByRole('button', { name, exact: true }).first(),
      click = (name: string) => button(name).click()
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, vault)
    await click('Выбрать папку Obsidian')
    await click('Использовать папку')
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Тест')
    await p.locator('dialog .primary').click()
    await click('Дневник')
    const field = p.getByLabel('Дневник', { exact: true }),
      day = await p.getByLabel('День дневника').inputValue(),
      file = join(vault, 'Дневник', day + '.md')
    await field.fill('Первый вариант')
    await field.blur()
    await expect
      .poll(() => existsSync(file) && readFileSync(file, 'utf8').includes('Первый вариант'), {
        timeout: 10000,
      })
      .toBe(true)
    const raw = readFileSync(file, 'utf8').replace('Первый вариант', 'Из Obsidian')
    writeFileSync(file, raw)
    await click('Сверить текст с Obsidian')
    await click('Отмена')
    await expect(field).toHaveValue('Первый вариант')
    expect(readFileSync(file, 'utf8')).toBe(raw)
    await click('Сверить текст с Obsidian')
    await expect(button('Подтвердить и обновить файл')).toBeDisabled()
    await p.getByLabel('Взять из Obsidian: Дневник').check()
    await click('Подтвердить и обновить файл')
    await expect(field).toHaveValue('Из Obsidian')
    await click('Знания и ошибки')
    await click('Ошибки и навыки')
    await expect(p.getByText('Пока нет попыток для разбора.')).toBeVisible()
    await click('Граф знаний')
    await click('В Obsidian')
    await click('Сохранить и обновлять автоматически')
    await expect(p.locator('dialog [role=status]')).toContainText('Автообновление включено')
    await click('Закрыть окно')
    await p.reload()
    await click('Дневник')
    await expect(field).toHaveValue('Из Obsidian')
    await click('Знания и ошибки')
    await click('Граф знаний')
    await click('В Obsidian')
    await click('Выключить')
    await expect(p.locator('dialog [role=status]')).toContainText('Автообновление выключено')
  } finally {
    await app.close()
    for (const d of [root, vault]) rmSync(d, { recursive: true, force: true })
  }
})
