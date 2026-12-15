import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
test.use({ channel: 'chrome' })
test('standalone experiments: compare window with brute force, track counts and break invariant', async ({
  browser,
}, info) => {
  const lesson = {
    title: 'A',
    intro: 'a',
    steps: ['a', 'b'],
    quiz: [{ question: '?', choices: ['a', 'b'], correct: 0, why: 'a' }],
    sections: ['window', 'growth'].map((type) => ({ title: type, text: 't', lab: { type } })),
  }
  const file = info.outputPath('lab.html')
  execFileSync(process.execPath, [
    '-e',
    `require('node:fs').writeFileSync(process.argv[1],require('./desktop/lesson.cjs').renderLesson(process.argv[2]))`,
    file,
    JSON.stringify(lesson),
  ])
  const errors: string[] = []
  for (const path of [file, 'docs/examples/window-lab.html']) {
    const page = await browser.newPage({ offline: true })
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(pathToFileURL(path).href)
    const lab = page.locator('[data-lab=window]')
    await lab.getByText('Контрпример').click()
    expect(await lab.locator('.numbers').textContent()).toMatch(/3 .*: 2/)
    await expect(lab.locator('.bad')).toHaveCount(3)
    await lab.locator('select').selectOption('ok')
    await expect(lab.locator('.bad')).toHaveCount(0)
    const failures = await lab.evaluate((root) => {
      const field = root.querySelector('input')!,
        errors: string[] = []
      for (let k = 0; k < 256; k++) {
        const a = k === 0 ? '' : k.toString(3)
        let best = 0
        for (let i = 0; i < a.length; i++)
          for (let j = i + 1; j <= a.length; j++)
            if (new Set(a.slice(i, j)).size === j - i) best = Math.max(best, j - i)
        field.value = a
        field.dispatchEvent(new Event('input'))
        const value = Number(root.querySelector('.numbers')!.textContent!.match(/\d+/)![0])
        if (value !== best) errors.push(a)
      }
      return errors
    })
    expect(failures).toEqual([])
    await page.locator('[data-lab=growth] input').fill('10')
    await expect(page.locator('.bar strong')).toHaveText(['10', '19', '45'])
    await page.setViewportSize({ width: 375, height: 720 })
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(375)
  }
  expect(errors).toEqual([])
})
