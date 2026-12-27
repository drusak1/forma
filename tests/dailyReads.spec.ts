import { test, expect, _electron as electron } from '@playwright/test'
import { caseById, catalogueUrl } from '../src/evidentlyCases.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('daily reading · two independent marks survive restart; midnight and no implicit requests', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-read-day-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7000)
    await app.evaluate(({ ipcMain }) => {
      const old = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).reads = []
      ipcMain.handle('action', (e, t, d) => {
        if (['link', 'ask'].includes(t)) {
          ;(globalThis as any).reads.push([t, d])
          return {}
        }
        return old(e, t, d)
      })
    })
    await p.getByRole('button', { name: 'Пока только на Mac' }).click()
    const btn = p.locator('.daily-reading'),
      pieces = p.locator('.daily-piece'),
      boxes = pieces.getByRole('checkbox')
    await expect(btn).toHaveCount(1)
    const data = (k: string) => p.evaluate((key) => (window as any).forma.state(key).value, k)
    const personal = await data('personal'),
      labs = await data('dailyLabs'),
      [day] = Object.keys(labs),
      old = (await data('dailyReads'))[day]
    const study = caseById.get(old.caseId)!
    await expect(btn).toContainText(study.title)
    const calls = () => app.evaluate(() => (globalThis as any).reads)
    await btn.click()
    await expect(pieces).toHaveCount(2)
    expect(await calls()).toHaveLength(0)
    for (const b of await pieces.getByRole('button').all()) await b.click()
    expect((await calls()).map(([t]: string[]) => t)).toEqual(['link', 'link'])
    expect((await calls())[1]).toEqual(['link', study.url])
    await p.locator('.daily-catalogue').click()
    expect((await calls())[2]).toEqual(['link', catalogueUrl])
    await expect(pieces.locator('input:checked')).toHaveCount(0)
    await boxes.nth(1).check()
    await p.locator('.daily-body textarea').fill('reading-only')
    await p.keyboard.press('Escape')
    await p.reload()
    await btn.click()
    await expect(boxes.first()).not.toBeChecked()
    await expect(boxes.last()).toBeChecked()
    await expect(p.locator('.daily-body textarea')).toHaveValue('reading-only')
    await expect(pieces.last()).toContainText(study.title)
    expect(
      await p.evaluate((v) => (window as any).forma.state('dailyReads', v).error, {
        ...old,
        caseId: '1111111111111111',
      }),
    ).toBe(true)
    await boxes.first().check()
    await p.keyboard.press('Escape')
    await expect(btn).toContainText('Готово')
    expect(await data('dailyLabs')).toEqual(labs)
    expect(
      await p.evaluate((v) => (window as any).forma.state('dailyReads', v).error, { ...old, checked: [2] }),
    ).toBe(true)
    await p.evaluate(() => {
      const t = Date.now() + 86400000
      Date.now = () => t
    })
    await expect(btn).toContainText('0 / 2')
    await btn.click()
    await expect(pieces.locator('input:checked')).toHaveCount(0)
    await expect(pieces.last()).not.toContainText(study.title)
    await p.getByRole('combobox', { name: 'Архив чтения' }).selectOption(day)
    await expect(pieces.locator('input:checked')).toHaveCount(2)
    await expect(p.locator('.daily-body textarea')).toHaveValue('reading-only')
    expect(await data('personal')).toEqual(personal)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
