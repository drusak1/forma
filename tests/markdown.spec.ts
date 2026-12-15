import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('stored Markdown tables in lesson chat and notes scroll independently of the thread', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-markdown-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    await page.getByText('Пока только на Mac').click()
    await page.getByText('Посмотреть пример').click()
    const resume = page.getByRole('button', { name: 'Продолжить', exact: true }).first()
    await expect(resume).toBeVisible()
    const table = '| Слово | Форма |\n|---|---|\n| droga | **na drodze** |'
    const wide = 'A | B | C | D | E | F | G | H | I\n---|---|---|---|---|---|---|---|---\n1|2|3|4|5|6|7|8|9'
    const literal = '```txt\n|---|---|\n```'
    await page.evaluate(
      ({ table, wide, literal }) => {
        const demo = window.forma!.state('demo').value as import('../src/domain.ts').State
        for (const s of demo.subjects) s.note = table
        for (const c of demo.chats)
          c.messages = [{ role: 'assistant', content: [table, wide, '$O(n)$', literal].join('\n\n') }]
        window.forma!.state('demo', demo)
      },
      { table, wide, literal },
    )
    await page.reload()
    await resume.click()
    const thread = page.locator('.thread')
    await expect(thread.locator('.md-table table')).toHaveCount(2)
    await expect(thread.getByRole('columnheader', { name: 'Слово' })).toBeVisible()
    await expect(thread.locator('td strong')).toHaveText('na drodze')
    await expect(thread.locator('pre code')).toContainText('|---|---|')
    await expect(thread.locator('.katex')).toHaveCount(1)
    await page.getByRole('button', { name: 'Конспект', exact: true }).first().click()
    await page.getByRole('button', { name: 'Исходный Markdown', exact: true }).click()
    await page.getByRole('button', { name: 'Просмотр', exact: true }).click()
    await expect(page.locator('.md-table td strong')).toHaveCount(2)
    expect(
      await thread
        .locator('.md-table')
        .last()
        .evaluate((el) => el.scrollWidth > el.clientWidth),
    ).toBe(true)
    expect(await thread.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
