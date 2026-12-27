import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('graph 0.4 · review AI changes, manual override survives, open a linked article and practice on a selection', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-graph-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).calls = 0
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'test', name: 'Test' }] }
        if (t === 'ask') {
          ;(globalThis as any).calls++
          const rows = JSON.parse(d.messages[1].content).existing
          const topics = rows.length
            ? rows.map((_: unknown, i: number) => ({
                number: i + 1,
                short: `Предложение ${i + 1}`,
                links: [],
              }))
            : ['Основа', 'Алфавит', 'Приветствие'].map((title, i) => ({
                title,
                track: 'Введение',
                short: title,
                links: i === 2 ? [{ from: 1, why: 'Знакомые слова нужны в диалоге' }] : [],
              }))
          return { answer: JSON.stringify({ topics }) }
        }
        return orig(e, t, d)
      })
    })
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Общаться')
    await p.locator('[name=name]').fill('Язык')
    await p.locator('dialog .primary').click()
    await click('Составить план')
    await click('Составить с ИИ')
    await expect(p.locator('.route-edit')).toContainText('Знакомые слова нужны в диалоге')
    await click('Сохранить маршрут')
    await p.locator('.study-plan').getByRole('checkbox', { name: 'Основа' }).click()
    await click('Граф обучения')
    await click('3. Приветствие')
    const panel = p.locator('.topic-panel')
    await expect(panel).toContainText('Знакомые слова нужны в диалоге')
    await click('Связи')
    await p.getByLabel('Подпись на графе').fill('Диалог')
    await p.locator('.graph-choices input').last().check()
    await click('Сохранить связи')
    await click('Закрыть граф')
    await click('Изменить план')
    await click('Предложить связи с ИИ')
    await expect(p.locator('.route-edit')).toContainText('Станет: Предложение 2')
    await expect(p.locator('.route-edit')).not.toContainText('Предложение 3')
    await click('Вернуть черновик до запроса')
    await expect(p.locator('.route-edit')).not.toContainText('Предложение 2')
    await click('Предложить связи с ИИ')
    await click('Сохранить маршрут')
    await p.reload()
    await click('Язык')
    await expect(p.locator('.study-plan')).toContainText('1 из 3')
    await click('Граф обучения')
    await click('3. Приветствие')
    await expect(p.locator('.graph-topic[aria-pressed=true]')).toContainText('Диалог')
    await expect(p.locator('.graph-links > path')).toHaveCount(2)
    await expect(p.locator('.timer')).toHaveCount(0)
    await click('Добавить статью')
    await p.getByLabel('Название статьи').fill('Пример')
    await p.getByText('Вставить текст').click()
    await p.getByLabel('Текст статьи').fill('Dzień dobry! PRIVATE')
    await click('Добавить текст')
    await click('Закрыть')
    await expect(panel).toContainText('Пример')
    await panel.getByText(/^Статья · Пример/).click()
    await p.getByLabel('Исходный фрагмент').evaluate((el: HTMLTextAreaElement) => {
      el.focus()
      el.setSelectionRange(0, 12)
    })
    await click('К практике по фрагменту')
    const draft = p.getByLabel('Сообщение', { exact: true })
    await expect(draft).toHaveValue(/Dzień dobry!/)
    await expect(draft).not.toHaveValue(/PRIVATE/)
    await expect(p.getByLabel('Режим занятия')).toHaveValue('practice')
    expect(await app.evaluate(() => (globalThis as any).calls)).toBe(3)
    expect(errors).toEqual([])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('graph 0.4 · offline lab, history, latest notebook chapter and resuming a scheduled review', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-graph-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await p.evaluate(() => {
      const uid = () => crypto.randomUUID(),
        id = uid(),
        stepId = uid(),
        chat = uid(),
        date = '2026-01-01'
      const body = JSON.stringify({
        title: 'Учебник',
        intro: 'Вводная',
        sections: [{ title: 'Границы', text: 'Полуинтервал поиска' }],
        steps: ['one', 'two'],
        quiz: [{ question: '?', choices: ['a', 'b'], correct: 0, why: 'SECRET' }],
      })
      const reading = { stepId, body, kind: 'lesson', title: 'Учебник', at: 10, id: uid() }
      ;(window as any).forma.state('personal', {
        version: 1,
        rule: '',
        subjects: [
          {
            id,
            name: 'Поиск',
            goal: 'Тест',
            source: '',
            note: '',
            rule: '',
            plans: [],
            steps: [{ id: stepId, track: 'База', title: 'Бинарный поиск', done: true, creditedBy: chat }],
            readings: [{ ...reading, id: uid(), title: 'Старый', at: 1 }, reading],
            attempts: [
              {
                id: uid(),
                chat,
                task: 'Задача',
                skill: 'Границы',
                slot: 0,
                turn: 1,
                date,
                result: 2,
                error: 'Индекс',
                axes: [1],
                reason: 'Подсказка',
              },
            ],
          },
        ],
        chats: [
          {
            id: chat,
            subject: id,
            title: 'Урок',
            stepId,
            date,
            draft: '',
            outcome: 2,
            summary: 'Результат',
            messages: [{ role: 'user', content: 'Мой ответ' }],
          },
        ],
        due: [
          { id: uid(), subject: id, chat, date, title: 'Повторение', done: false, fresh: true, moves: 0 },
        ],
        entries: [],
      })
    })
    await p.reload()
    await click('Поиск')
    await click('Граф обучения')
    const panel = p.locator('.topic-panel')
    await expect(panel).toContainText('Результат')
    await click('Эксперимент · Бинарный поиск')
    for (let i = 0; i < 3; i++) await click('Следующий шаг')
    await expect(p.locator('.topic-lab')).toContainText('Позиция: 1.')
    await p.keyboard.press('Escape')
    await panel.getByText(/^История темы/).click()
    await expect(p.locator('.topic-history')).toContainText('Границы')
    await p.keyboard.press('Escape')
    await expect(panel).toContainText('Последний конспект · Учебник')
    await click('Практика по конспекту')
    await click('Границы →')
    await expect(p.getByLabel('Сообщение', { exact: true })).toHaveValue(/Полуинтервал поиска/)
    await expect(p.getByLabel('Сообщение', { exact: true })).not.toHaveValue(/SECRET/)
    for (let i = 0; i < 2; i++) {
      await click('Поиск')
      await click('Граф обучения')
      await panel
        .getByText(/^Повтор ·/)
        .first()
        .click()
      await expect(p.getByText('Реши с чистого листа')).toBeVisible()
    }
    expect(await p.evaluate(() => (window as any).forma.state('personal').value.chats.length)).toBe(3)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('chapter and graph cross-links jump to the right section without changing progress', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-links-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5200)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ shell }) => {
      shell.openExternal = async (url) => {
        ;(globalThis as any).opened = url
      }
    })
    await p.evaluate(() => {
      const uid = () => crypto.randomUUID()
      const steps = ['Асимптотика', 'BFS', 'Алгоритм Дейкстры'].map((title) => ({
        id: uid(),
        title,
        track: 'Задачи',
        done: false,
        after: [],
      }))
      const readings = steps.slice(0, 2).map(({ id: stepId, title }, i) => ({
        id: uid(),
        title,
        at: 1 + i,
        stepId,
        kind: 'lesson',
        body: JSON.stringify({
          title,
          intro: 'Начало',
          sections: [
            { title: 'Пример', text: 'Введение' },
            { title: i ? 'Очередь' : 'Графы: обход BFS', text: 'Граф' },
          ],
          steps: ['a', 'b'],
          quiz: [{ question: '?', choices: ['a', 'b'], correct: 0, why: 'a' }],
        }),
      }))
      ;(window as any).forma.state('personal', {
        version: 1,
        subjects: [
          {
            id: uid(),
            name: 'Тест переходов',
            goal: 'Тест',
            source: '',
            note: '',
            rule: '',
            plans: [],
            steps,
            readings,
          },
        ],
        chats: [],
        entries: [],
        due: [],
        rule: '',
      })
    })
    await p.reload()
    await click('Тест переходов')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    const first = p.locator('.library .reading-item').first()
    await first.locator('.reading-connections summary').click()
    await first.locator('.reading-connections button').click()
    const opened = () => app.evaluate(() => (globalThis as any).opened)
    await expect.poll(opened).toMatch(/^file:.*\.html#s1$/)
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Занятия', exact: true })
      .click()
    await click('Граф обучения')
    await click('2. BFS')
    const panel = p.locator('.topic-panel')
    await expect(panel.locator('.reading-connections')).toContainText('Графы: обход BFS')
    await panel.locator('.topic-relative.extra').filter({ hasText: 'Дейкстры' }).click()
    await expect(panel.locator('h3').first()).toHaveText('Алгоритм Дейкстры')
    await expect(p.locator('.graph-links > path')).toHaveCount(0)
    await expect(p.locator('.graph-view > header')).toContainText('Пройдено 0 из 3')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
