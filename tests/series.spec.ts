import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('today to fresh practice, plan confirmation and undo, study modes and analytics', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-series-')),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          ;(globalThis as any).last = JSON.stringify(d.messages)
          return {
            answer: 'Задание без подсказок',
            usage: { model: 'fake', ms: 2000, tokens: { input: 120, output: 30, cached: 40 } },
          }
        }
        return orig(e, t, d)
      })
    })
    await p.evaluate(() => {
      const sid = crypto.randomUUID(),
        id = crypto.randomUUID(),
        date = new Date(Date.now() - 3 * 86400000).toLocaleDateString('sv-SE')
      ;(window as any).forma.state('personal', {
        version: 1,
        subjects: [
          {
            id: sid,
            name: 'Math',
            rule: '',
            note: 'SECRET',
            source: 'hidden',
            goal: 'Practice',
            plans: [],
            steps: [{ id: crypto.randomUUID(), track: 'Concepts', title: 'Next', done: false }],
            attempts: [
              {
                id: crypto.randomUUID(),
                slot: 0,
                turn: 2,
                chat: id,
                date,
                task: 'Problem',
                skill: 'Logic',
                result: 2,
                axes: [1],
                reason: 'SECRET',
                error: 'index',
              },
            ],
          },
        ],
        chats: [
          {
            id,
            subject: sid,
            date,
            title: 'Previous',
            outcome: 2,
            draft: '',
            messages: [
              { role: 'assistant', content: 'SECRET hint' },
              { role: 'user', content: 'SECRET reply' },
            ],
          },
        ],
        entries: [],
        due: [],
        rule: '',
      })
    })
    await p.reload()
    await expect(p.locator('.coach')).toContainText('Problem')
    await click('15 мин')
    await expect(p.locator('.coach')).toContainText('Вспомнить')
    await click('30 мин')
    await click('Предложение для плана')
    await click('Добавить в план')
    await expect(p.locator('.coach')).toHaveCount(0)
    await click('Отменить добавление')
    await expect(p.locator('.coach')).toBeVisible()
    await click('Начать занятие')
    await p.getByLabel('Режим занятия').selectOption('exam')
    await click('Получить задание')
    await expect(p.locator('.assistant')).toContainText('Задание без подсказок')
    const request = await app.evaluate(() => (globalThis as any).last)
    expect(request).not.toContain('SECRET')
    expect(request).toContain('remainingMinutes')
    expect(request).toContain('Problem')
    await p.getByText('Объяснить иначе').click()
    await click('Больше строгости')
    await expect(p.getByLabel('Сообщение', { exact: true })).toHaveValue('Больше строгости')
    await click('Настройки профиля')
    await click('ChatGPT')
    await p.getByText('Время и расход моделей').click()
    await expect(p.locator('dialog')).toContainText('вход 120, выход 30')
    await p.getByText('Оценить по тарифу API').click()
    for (const label of ['Вход', 'Выход', 'Кэш']) await p.getByLabel(label, { exact: true }).fill('2')
    await expect(p.locator('dialog')).toContainText('$0.00030')
    await click('Сбросить счётчики')
    await expect(p.locator('dialog')).toContainText('Пока нет замеров.')
    await click('Закрыть')
    await click('Math')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Практика', exact: true })
      .click()
    await click('Аналитика')
    await expect(p.locator('.analysis-panel')).toContainText('logic')
    await click('7 дней')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Тьютор', exact: true })
      .click()
    await p.getByLabel('Формат по умолчанию').selectOption('lecture')
    await p.getByText('Как объяснять в этом предмете').click()
    await p.getByLabel('Глубина').selectOption('2')
    await p.reload()
    await click('Math')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Тьютор', exact: true })
      .click()
    await expect(p.getByLabel('Формат по умолчанию')).toHaveValue('lecture')
    await expect(p.getByLabel('Глубина')).toHaveValue('2')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('reader sends only the selected paragraph, reopens on the right page and recalculates softmax', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-reader-')),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          ;(globalThis as any).last = JSON.stringify(d.messages)
          return { answer: 'Тестовый разбор\n<forma-plot>sigmoid</forma-plot>' }
        }
        return orig(e, t, d)
      })
    })
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('ML')
    await p.locator('dialog .primary').click()
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await click('Статьи предмета')
    await p.getByLabel('Название статьи').fill('Attention')
    await p.getByText('Вставить текст').click()
    await p
      .getByLabel('Текст статьи')
      .fill('a'.repeat(3799) + '\nSelection PRIVATE Selection arXiv:1706.03762')
    await click('Добавить текст')
    await p.getByTitle('Следующий фрагмент').click()
    const box = p.getByLabel('Исходный фрагмент')
    await expect(box).toHaveValue('Selection PRIVATE Selection arXiv:1706.03762')
    await box.focus()
    await box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(18, 18))
    for (let i = 0; i < 9; i++) await box.press('Shift+ArrowRight')
    await expect(p.locator('.reader blockquote')).toHaveText('Selection')
    await p.getByText('Ссылки из текста · 1').click()
    await expect(p.locator('.reader-references')).toContainText('https://arxiv.org/abs/1706.03762')
    await click('Лаборатория по выделению')
    await expect(p.locator('.workbench')).not.toContainText('Градиентный спуск')
    await expect(p.locator('.workbench')).not.toContainText('Скользящее окно')
    await p.locator('.workbench summary').click()
    await expect(p.getByLabel('Текст упражнения')).toHaveValue('Selection')
    await p.keyboard.press('Escape')
    await expect(p.locator('.workbench')).toHaveCount(0)
    await expect(box).toBeVisible()
    await expect(p.locator('.reader blockquote')).toHaveText('Selection')
    await click('Проверить тезис')
    await expect(p.getByLabel('Вопрос к статье')).toHaveValue(/дословную опору/)
    await click('Разобрать')
    await expect(p.getByText('Тестовый разбор')).toBeVisible()
    const request = await app.evaluate(() => (globalThis as any).last)
    expect(request).toContain('Selection')
    expect(request).not.toContain('PRIVATE')
    await p.getByText('Прочитано', { exact: true }).click()
    await expect(p.locator('.plot')).toBeVisible()
    await click('Эксперимент · Attention')
    await click('Станут ровнее')
    await expect(p.locator('.heat-matrix span')).toHaveCount(18)
    await p.locator('.attention:not(:has(.plot)) input').fill('1')
    await expect(p.locator('.attention:not(:has(.plot))')).toContainText('отличий нет')
    await p.reload()
    await click('ML')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await click('Читать · Attention')
    await expect(p.getByLabel('Место чтения')).toHaveValue('1')
    await expect(p.locator('.reader')).toContainText('Прочитано 1 из 2')
    await click('К этому месту')
    await expect.poll(() => box.evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(18)
    await expect
      .poll(() =>
        box.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd)),
      )
      .toBe('Selection')
    await expect(p.locator('.attention:not(:has(.plot))')).toContainText('отличий нет')
    await expect(p.getByText('Тестовый разбор')).toBeVisible()
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
