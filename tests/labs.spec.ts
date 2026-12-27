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

test('exported chapters: change the input, count work and recover concepts offline', async ({
  browser,
}, info) => {
  const page = await browser.newPage({ offline: true })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  const show = async (title: string) => {
    const file = info.outputPath('chapter.html')
    const lesson = {
      title,
      intro: 'Тренировка',
      sections: [{ title: 'Проверка', text: 'Задача' }],
      steps: ['Первый', 'Второй'],
      quiz: [{ question: 'Два?', choices: ['да', 'нет'], correct: 0, why: 'Да' }],
      sheet: [{ term: 'Bitset', meaning: 'Компактное хранение флагов' }],
    }
    execFileSync(process.execPath, [
      '-e',
      `const {prepareChapter}=require('./desktop/lesson-format.cjs');require('node:fs').writeFileSync(process.argv[1],require('./desktop/lesson.cjs').renderLesson(prepareChapter(process.argv[2]).body))`,
      file,
      JSON.stringify(lesson),
    ])
    await page.goto(pathToFileURL(file).href)
  }
  await show('Асимптотика: O, Ω и Θ')
  const lab = (name: string) => page.locator(`[data-model=${name}]`)
  await expect(lab('loops').locator('.result')).toContainText('= 15 вызовов')
  await lab('loops').locator('select').selectOption({ index: 1 })
  await expect(lab('loops').locator('.result')).toContainText('= 30 вызовов')
  await lab('loops').locator('select').selectOption({ index: 2 })
  await expect(lab('loops').locator('.result')).toContainText('= 64 вызовов')
  await lab('loops').locator('input').fill('5')
  await expect(lab('loops').locator('.result')).toContainText('= 160 вызовов')
  await expect(lab('bst').locator('.result')).toContainText('узлов: 4')
  await lab('bst').locator('select').selectOption({ index: 1 })
  await expect(lab('bst').locator('.result')).toContainText('узлов: 15')
  await lab('recursion').locator('select').selectOption({ index: 2 })
  await expect(lab('recursion').locator('.result')).toContainText('уровней: 80')
  await lab('graph').locator('select').selectOption({ index: 2 })
  await expect(lab('graph').locator('output')).toHaveText('V = 8, E = 28')
  await show('Графы: списки и матрицы смежности')
  const graph = page.locator('#graph-demo')
  await expect(graph.locator('circle')).toHaveCount(5)
  await expect(graph.locator('.algorithm')).toHaveValue('base')
  await expect(graph.locator('.result')).toContainText('12 записей')
  await graph.locator('.bridge').uncheck()
  await expect(graph.locator('.result')).toContainText('10 записей')
  await expect(graph.locator('line')).toHaveCount(5)
  await show('BFS и DFS: обходы графов')
  const step = () => graph.locator('.next').click()
  await step()
  await expect(graph.locator('.state')).toContainText('B → C')
  await step()
  await expect(graph.locator('.state')).toContainText('E: 2')
  await graph.locator('.bridge').uncheck()
  for (let i = 0; i < 5; i++) await step()
  // A–C–E still has length two. For B, however, removing B–E changes the distance.
  await expect(graph.locator('.state')).toContainText('E: 2')
  await graph.locator('.source').selectOption('B')
  for (let i = 0; i < 5; i++) await step()
  await expect(graph.locator('.state')).toContainText('E: 2')
  await graph.locator('.bridge').check()
  await step()
  await expect(graph.locator('.state')).toContainText('E: 1')
  await graph.locator('.source').selectOption('A')
  await graph.locator('.algorithm').selectOption('dfs')
  await step()
  await step()
  await expect(graph.locator('.state')).toContainText('A → B → D')
  await graph.locator('.prev').click()
  await expect(graph.locator('.counter')).toHaveText('Шаг 1 / 9')
  await show('Алгоритм Дейкстры')
  for (let i = 0; i < 5; i++) await step()
  await expect(graph.locator('.state')).toContainText('E: 4')
  await graph.locator('.cost').fill('1')
  for (let i = 0; i < 5; i++) await step()
  await expect(graph.locator('.state')).toContainText('E: 2')
  await graph.locator('.source').selectOption('E')
  await expect(graph.locator('.state')).toContainText('E: 0')
  await show('Битовые массивы')
  await expect(graph).toHaveCount(0)
  await expect(page.locator('[data-model]')).toHaveCount(0)
  await page.locator('#recall input').fill('bitset')
  await page.getByText('Сверить', { exact: true }).click()
  await expect(page.locator('#recall')).toContainText('Совпало')
  expect(errors).toEqual([])
  await page.close()
})
