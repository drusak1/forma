import { test, expect, _electron as electron } from '@playwright/test'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
test('attach notes and Google Docs when creating Polish, check saved settings, refresh and remove', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-source-')),
    folder = join(dir, 'Polski')
  mkdirSync(folder)
  writeFileSync(join(folder, 'słowa.md'), 'Wczoraj było ciepło')
  const launch = () => electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  let app = await launch()
  try {
    let page = await app.firstWindow()
    const fake = async () =>
      app.evaluate(({ dialog }, folder) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
        globalThis.fetch = async (input) =>
          String(input).startsWith('https://docs.google.com/document/')
            ? new Response('Zadanie domowe')
            : new Response('', { status: 403 })
      }, folder)
    await fake()
    await page.getByText('Пока только на Mac').click()
    await page.getByText('Создать предмет', { exact: true }).first().click()
    await page.locator('[name=goal]').fill('Писать по-польски')
    await page.locator('[name=name]').fill('Польский')
    await page.getByText('Выбрать папку Obsidian', { exact: true }).click()
    await expect(page.locator('.source-fields')).toContainText('Polski · заметок: 1')
    const link = 'https://docs.google.com/document/d/1234_56789-example/edit'
    await page.locator('dialog input[type=url]').fill(link)
    await page.locator('dialog .primary').click()
    await expect(page.locator('.source-status')).toContainText('Google Drive')
    await app.close()
    app = await launch()
    page = await app.firstWindow()
    await fake()
    await page.getByText('Польский', { exact: true }).first().click()
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await page.locator('.source-status').click()
    await expect(page.locator('dialog input[type=url]')).toHaveValue(link)
    await page.getByTitle('Обновить сейчас').click()
    await expect(page.locator('.source-fields')).toContainText('14 знаков')
    await page.getByTitle('Отключить папку').click()
    await page.getByTitle('Отключить документ').click()
    await page.locator('dialog .primary').click()
    await expect(page.locator('.source-status')).toHaveCount(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
