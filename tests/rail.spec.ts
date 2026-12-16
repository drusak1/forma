import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('lesson rail · scoped history, files, graph and notes preserve a running lesson; fresh attempts hide evidence', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-rail-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(5000)
    const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await page.getByText('С чего начнём?').waitFor()
    await page.evaluate(() => {
      const uid = () => crypto.randomUUID(),
        id = uid(),
        topic = uid(),
        other = uid(),
        chat = uid(),
        date = '2026-01-02'
      const reading = {
        id: uid(),
        kind: 'summary',
        body: 'Итог',
        stepId: topic,
        title: 'Текущий итог',
        at: 10,
      }
      ;(window as any).forma.state('personal', {
        version: 1,
        rule: '',
        subjects: [
          {
            id,
            name: 'Тест',
            source: '',
            goal: 'Практика',
            note: '',
            plans: [],
            rule: '',
            steps: [
              { id: topic, title: 'Окно', track: 'Строки', done: false, partial: 45 },
              { id: other, title: 'Дерево', track: 'Структуры', done: false },
            ],
            readings: [
              reading,
              { ...reading, id: uid(), title: 'Чужая тема', stepId: other },
              { ...reading, id: uid(), title: 'Удалённый итог', trashed: true },
            ],
            attempts: [
              {
                id: uid(),
                chat,
                task: 'Подстрока',
                date,
                slot: 0,
                turn: 1,
                axes: [1],
                result: 2,
                error: 'Сдвиг границы',
                skill: 'Индексы',
                reason: 'Требовалась помощь',
              },
            ],
          },
        ],
        chats: [
          {
            id: chat,
            subject: id,
            title: 'Окно',
            stepId: topic,
            date,
            draft: '',
            messages: [
              { role: 'user', content: 'Сдвину правую границу' },
              { role: 'assistant', content: 'А что с левой?', task: 'Выбор границы' },
            ],
            progress: {
              plan: [
                { turn: 1, label: 'Начало' },
                { turn: 0, label: 'Применение' },
              ],
              reason: 'Есть попытка',
              topic: 45,
              mode: 'practice',
            },
          },
          {
            id: uid(),
            subject: id,
            title: 'Проверка',
            stepId: topic,
            date,
            fresh: true,
            messages: [],
            draft: '',
          },
        ],
        due: [],
        entries: [],
      })
    })
    await page.reload()
    await page.locator('.history').getByText('Окно', { exact: true }).click()
    const rail = page.locator('.lesson-rail'),
      toggle = page.getByTitle('Обзор занятия'),
      draft = page.getByLabel('Сообщение', { exact: true })
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
    await expect(rail).toContainText('45%')
    await expect(rail).toContainText('Выбор границы')
    await expect(rail).toContainText('С подсказкой')
    await expect(rail).toContainText('Текущий итог')
    await expect(rail).not.toContainText(/Чужая тема|Удалённый итог/)
    await rail.getByTitle('Показать ответ в чате').click()
    await expect(page.locator('.messages .user')).toBeFocused()
    await rail.getByText(/^Подход ·/).click()
    await rail.getByLabel('Глубина для предмета').selectOption('2')
    await expect(rail).toContainText('Подход · Углубиться')
    await draft.fill('Дай одну подсказку')
    await expect(rail).toContainText('Подход · Одна подсказка')
    await draft.fill('')
    await expect(rail).toContainText('Подход · Углубиться')
    await rail.getByText(/^Открытые ошибки/).click()
    await expect(rail.getByText(/Сдвиг границы/)).toBeVisible()
    await click('Продолжить')
    const timer = () => page.evaluate(() => (window as any).forma.state('personal').value.timer.id)
    const before = await timer()
    await draft.fill('Мой черновик')
    await click('Материалы: Окно')
    await expect(page.locator('.lesson-resources')).toContainText('Файлы не прикреплены')
    await page.keyboard.press('Escape')
    await click('Граф обучения')
    await expect(page.locator('.topic-panel h3')).toHaveText('Окно')
    await click('Закрыть граф')
    await rail.locator('.rail-next').click()
    await expect(page.locator('.topic-panel h3')).toHaveText('Дерево')
    await click('Закрыть граф')
    await click('Конспекты предмета')
    await expect(rail).toHaveCount(0)
    await page.getByTitle('Закрыть конспект').click()
    await expect(rail).toBeVisible()
    await expect(draft).toHaveValue('Мой черновик')
    expect(await timer()).toBe(before)
    for (const [width, height] of [
      [930, 660],
      [1360, 910],
    ]) {
      await page.setViewportSize({ width, height })
      await expect(page.getByTitle('Отправить', { exact: true })).toBeInViewport()
      await expect(rail).toBeInViewport()
      expect(
        await page
          .locator('.lesson,.lesson-rail,.composer,.live-plan')
          .evaluateAll((nodes) =>
            nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className),
          ),
      ).toEqual([])
    }
    await page.getByTitle('Пауза').click()
    await expect(rail).toContainText('Пауза')
    await page.locator('.history').getByText('Проверка', { exact: true }).click()
    await expect(rail).toContainText('С чистого листа')
    await expect(rail).toContainText('Подход · Самостоятельная попытка')
    await expect(rail).not.toContainText(/Текущий итог|Сдвиг границы|Граф обучения/)
    await expect(rail.locator('.lesson-files')).toHaveCount(0)
    await toggle.click()
    await page.reload()
    await page.locator('.history').getByText('Окно', { exact: true }).click()
    await expect(draft).toHaveValue('Мой черновик')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
