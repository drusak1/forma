import { _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
const temp = mkdtempSync(join(tmpdir(), 'forma-bundle-'))
const executablePath = resolve('release/Forma-darwin-arm64/Forma.app/Contents/MacOS/Forma')
let app
try {
  app = await electron.launch({ executablePath, args: [`--user-data-dir=${temp}`], timeout: 18000 })
  const info = await app.evaluate(({ app }) => ({
    packaged: app.isPackaged,
    path: app.getPath('userData'),
    version: app.getVersion(),
  }))
  assert.ok(info.packaged && info.path.endsWith(temp.split('/').pop()))
  const page = await app.firstWindow()
  await page.getByText('Где хранить занятия?').waitFor({ timeout: 5000 })
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  const vault = join(temp, 'Forma')
  mkdirSync(vault)
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, vault)
  await page.getByText('Выбрать папку Obsidian', { exact: true }).click()
  await page.getByText('Использовать папку', { exact: true }).click({ timeout: 5000 })
  await page.getByRole('button', { name: 'Настройки профиля' }).click()
  await page
    .locator('.vault-preview')
    .getByText(/SQLite/)
    .waitFor({ timeout: 5000 })
  assert.ok(existsSync(join(vault, 'Forma.sqlite')))
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await page.getByText('Посмотреть пример').click()
  await page.getByText('Скользящее окно', { exact: true }).first().waitFor({ timeout: 5000 })
  console.log('Packaged Forma', info.version, 'ready')
} finally {
  await app?.close()
  rmSync(temp, { recursive: true, force: true })
}
