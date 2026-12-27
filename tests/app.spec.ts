import { pathToFileURL, fileURLToPath } from 'node:url'
import { test, expect, _electron as electron } from '@playwright/test'
import { realpathSync, mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('desktop · returning learner', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'forma-test-'))
  const vault = mkdtempSync(join(folder, 'vault-'))
  const launch = async () => {
    const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: folder } })
    const page = await app.firstWindow()
    page.on('pageerror', (err) => console.error(err.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.error(m.text())
    })
    return { app, page }
  }
  let { page, app } = await launch()
  const btn = (name: string) => page.getByRole('button', { name, exact: true }).first()
  const click = async (name: string) => btn(name).click({ timeout: 4000 })
  const title = async (t: string) => page.getByTitle(t, { exact: true }).first().click({ timeout: 4000 })
  try {
    await click('Пока только на Mac')
    await expect(btn('Создать предмет')).toBeVisible()
    await page.screenshot({ path: '.qa/welcome.png' })
    await page.getByText('Посмотреть пример').click()
    await expect(btn('Продолжить')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '.qa/today.png' })
    expect(await page.locator('.ask').evaluate((el) => getComputedStyle(el).flexDirection)).toBe('row')
    await click('Продолжить')
    await expect(page.getByTitle('Стек рекурсии')).toHaveCount(0)
    await expect(page.getByTitle('Лаборатория')).toHaveCount(0)
    await title('Пауза')
    await click('Конспект')
    await click('Исходный Markdown')
    await click('Просмотр')
    await page.screenshot({ path: '.qa/lesson.png' })
    await click('Активность')
    await expect(page.locator('.grid button')).toHaveCount(371)
    await page.screenshot({ path: '.qa/activity.png' })
    await click('Выйти из демо')
    await click('Создать предмет')
    await page.locator('[name=goal]').fill('Алгоритмы для интервью')
    await page.locator('[name=name]').fill('Алгоритмы')
    await page.getByText('Недельная цель').click()
    await page.locator('dialog .primary').click()
    await click('Маршрут')
    await page.locator('[name=topic]').fill('Разбиение строки')
    await click('Добавить')
    await click('Сохранить маршрут')
    await expect(page.getByText('Разбиение строки').first()).toBeVisible()
    await click('Начать занятие')
    await page.getByLabel('Сообщение').fill('LC 131')
    await title('Отправить')
    await expect(page.getByText('Войти через ChatGPT')).toBeVisible()
    await click('Закрыть')
    await click('Конспект')
    await click('Исходный Markdown')
    await page.getByLabel('Конспект', { exact: true }).fill('Пробный конспект')
    await title('Пауза')
    await app.close()
    ;({ page, app } = await launch())
    await expect(btn('Продолжить')).toBeVisible()
    await click('Продолжить')
    await expect(page.getByLabel('Сообщение')).toHaveValue('LC 131')
    await click('Конспект')
    await click('Исходный Markdown')
    await expect(page.getByLabel('Конспект', { exact: true })).toHaveValue('Пробный конспект')
    await click('Завершить')
    await page.locator('dialog select').selectOption('2')
    await click('Сохранить итог')
    await expect(page.getByText('Вернуться позже')).toBeVisible()
    await click('Календарь')
    await page.locator('.top .outline').click()
    page.on('dialog', (d) => d.accept())
    await click('Сохранить')
    await expect(page.getByText(/1 \/ 4 дн/)).toBeVisible()
    await page.screenshot({ path: '.qa/calendar.png' })
    await page.getByRole('button', { name: 'Алгоритмы', exact: true }).first().click()
    await click('Конспект')
    await click('Настройки профиля')
    await click('Obsidian')
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, vault)
    await click('Подключить папку Obsidian')
    await click('Выбрать папку Obsidian')
    await click('Использовать папку')
    await click('Алгоритмы')
    await click('Конспект')
    await click('Исходный Markdown')
    const file = join(
      vault,
      readdirSync(vault).find((name) => name.startsWith('Forma-') && name.endsWith('.md'))!,
    )
    expect(readFileSync(file, 'utf8')).toBe('Пробный конспект')
    writeFileSync(file, 'Изменено в редакторе')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    const note = page.getByLabel('Конспект', { exact: true })
    await expect(note).toHaveValue('Изменено в редакторе')
    await note.fill('Моя версия')
    writeFileSync(file, 'Внешняя версия')
    await click('Сохранить сейчас')
    await expect(page.getByText('Сравнить с файлом')).toBeVisible()
    expect(readFileSync(file, 'utf8')).toBe('Внешняя версия')
    await expect(note).toHaveValue('Моя версия')
    await page.getByText('Сравнить с файлом').click()
    await click('Объединить локально')
    await page.waitForTimeout(1250)
    expect(readFileSync(file, 'utf8')).toBe('Внешняя версия')
    await click('Отменить объединение')
    await expect(note).toHaveValue('Моя версия')
    await click('Объединить локально')
    await click('Подтвердить и записать')
    await expect(note).toHaveValue('Моя версия\n\n---\n\nВнешняя версия')
    expect(readFileSync(file, 'utf8')).toBe(await note.inputValue())
  } finally {
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
test('goal-driven method · draft is reviewed and isolated from changed goals', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-method-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    // Simulate the provider only in this isolated test instance.
    await page.getByText('Пока только на Mac').click()
    await page.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('action')
      ipcMain.handle('action', (_event, task, data) => {
        if (task === 'materials' && data.op === 'status') return { sources: {} }
        if (task === 'status') return { connected: true }
        if (task === 'models') return { connected: true, models: [{ slug: 'fixture', name: 'Fixture' }] }
        if (task === 'ask' && data.messages[0].content.includes('Примеры проектирования'))
          return { answer: 'Сначала оцени смысл письма и его тон.' }
        if (task === 'ask')
          return {
            answer: data.messages[0].content.includes('Проверяй тон письма')
              ? 'Учитываю методику'
              : 'Только цель',
          }
        return {}
      })
    })
    await page.reload()
    const click = (name: string) =>
      page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 })
    await click('Создать предмет')
    await expect(page.locator('dialog select')).toHaveCount(0)
    await page.locator('[name=goal]').fill('Писать понятные письма клиентам')
    await page.locator('dialog .primary').click()
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Тьютор', exact: true })
      .click()
    await click('Методика')
    await click('Предложить методику по цели')
    await click('Отклонить')
    await expect(page.locator('dialog textarea')).toHaveValue('')
    await click('Предложить методику по цели')
    await click('Взять за основу')
    await expect(page.locator('dialog textarea')).toHaveValue('Сначала оцени смысл письма и его тон.')
    await click('Закрыть')
    await click('Методика')
    await expect(page.locator('dialog textarea')).toHaveValue('')
    await page.locator('dialog textarea').fill('Проверяй тон письма')
    await click('Сохранить методику')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Занятия', exact: true })
      .click()
    await click('Начать занятие')
    await page.getByLabel('Сообщение').fill('С чего начать?')
    await page.getByTitle('Отправить').click()
    await expect(page.getByText('Учитываю методику')).toBeVisible()
    await page.locator('.top .link').first().click()
    await page.getByTitle('Настройки предмета').click()
    await page.locator('[name=goal]').fill('Сдать IELTS')
    await click('Сохранить')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Тьютор', exact: true })
      .click()
    await click('Методика')
    await expect(page.locator('dialog textarea')).toHaveValue('')
    await expect(page.getByText(/Предыдущая методика отключена/)).toBeVisible()
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('visible plan · preview, completion, reopening and undo', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-plan-'))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    await page.getByText('Пока только на Mac').click()
    await page.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('action')
      ipcMain.handle('action', (_event, task, data) => {
        if (task === 'status') return { connected: true }
        if (task === 'models') return { connected: true, models: [{ slug: 'fixture', name: 'Fixture' }] }
        if (task === 'ask' && JSON.parse(data.messages[1].content).goal === 'Подготовиться к интервью')
          return {
            answer:
              '## Массивы\n- [ ] Хеш-таблицы\n- [ ] Два указателя\n- [ ] Скользящее окно\n## Поиск\n- [ ] Бинарный поиск\n## Деревья\n- [ ] Обход в глубину\n- [ ] Обход в ширину',
          }
        return {}
      })
    })
    await page.reload()
    const click = (name: string) =>
      page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 })
    await click('Создать предмет')
    await page.locator('[name=goal]').fill('Подготовиться к интервью')
    await page.locator('[name=name]').fill('Алгоритмы')
    await page.locator('dialog .primary').click()
    await click('Составить план')
    await click('Составить с ИИ')
    await expect(page.getByRole('status')).toContainText('Новых тем: 6')
    await click('Закрыть')
    await expect(page.locator('.study-plan progress')).toHaveCount(0)
    await click('Составить план')
    await click('Составить с ИИ')
    await expect(page.getByRole('status')).toContainText('Новых тем: 6')
    await click('Сохранить маршрут')
    await expect(page.locator('.timer')).toHaveCount(0)
    await expect(page.locator('.study-plan')).toContainText('0 из 6')
    await click('Граф обучения')
    const graph = page.locator('.graph-view')
    await expect(graph.locator('.graph-topic')).toHaveCount(6)
    await click('Весь граф')
    await click('3. Скользящее окно')
    await click('Связи')
    await graph.locator('.graph-choices input').first().check()
    await click('Сохранить связи')
    await expect(graph.locator('.graph-links > path')).toHaveCount(6)
    await click('Закрыть граф')
    await expect(page.locator('.timer')).toHaveCount(0)
    await click('Показать весь план (6)')
    await expect(page.locator('.study-plan li')).toHaveCount(6)
    await click('Начать занятие')
    await click('Завершить')
    await page.locator('[name=completed]').check()
    await click('Сохранить итог')
    await expect(page.locator('.study-plan')).toContainText('1 из 6')
    await expect(page.locator('.hero h2')).toHaveText('Два указателя')
    await page.reload()
    await click('Алгоритмы')
    await expect(page.locator('.study-plan')).toContainText('17%')
    await click('Граф обучения')
    await expect(graph.locator('.graph-topic.cleared')).toHaveCount(1)
    await expect(graph.locator('.graph-topic.current')).toContainText('Два указателя')
    await expect(graph.locator('.graph-links > path')).toHaveCount(6)
    await click('Закрыть граф')
    await page.locator('.study-plan').screenshot({ path: '.qa/plan.png' })
    await page.getByRole('checkbox', { name: 'Хеш-таблицы' }).click()
    await expect(page.locator('.study-plan')).toContainText('0 из 6')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('profile in Obsidian · auto copy, import into clean Mac from SQLite only, undo', async () => {
  const root = mkdtempSync(join(tmpdir(), 'forma-transfer-'))
  const { mkdirSync, unlinkSync } = await import('node:fs')
  const vault = join(root, 'Forma')
  mkdirSync(vault)
  const launch = async (name: string) => {
    const dir = join(root, name)
    mkdirSync(dir, { recursive: true })
    const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, vault)
    const page = await app.firstWindow()
    page.on('dialog', (d) => d.accept())
    page.on('pageerror', (err) => console.error(err.message))
    const click = async (name: string) =>
      page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 })
    return { app, page, click }
  }
  let { page, app, click } = await launch('source')
  try {
    await page.screenshot({ path: '.qa/workspace.png' })
    await click('Выбрать папку Obsidian')
    await expect(page.getByText('Использовать папку')).toBeVisible()
    expect(readdirSync(vault)).toHaveLength(0)
    await click('Использовать папку')
    await click('Создать предмет')
    await page.locator('[name=goal]').fill('Понять динамику')
    await page.locator('dialog .primary').click()
    await expect
      .poll(() => readFileSync(join(vault, 'Forma.md'), 'utf8'), { timeout: 10000 })
      .toContain('Понять динамику')
    await click('Конспект')
    await click('Исходный Markdown')
    await page.getByLabel('Конспект', { exact: true }).fill('Перед закрытием')
    await expect(page.getByText(/Записано в Obsidian/)).toBeVisible()
    await app.close()
    const noteFile = join(
      vault,
      readdirSync(vault).find((n) => n.startsWith('Forma-'))!,
    )
    writeFileSync(noteFile, 'Исправлено в Obsidian')
    ;({ page, app, click } = await launch('source'))
    await click('Понять динамику')
    await click('Конспект')
    await click('Исходный Markdown')
    await expect(page.getByLabel('Конспект', { exact: true })).toHaveValue('Исправлено в Obsidian')
    await app.close()
    unlinkSync(noteFile)
    unlinkSync(join(vault, 'Forma.json'))
    unlinkSync(join(vault, 'Forma.md'))
    ;({ page, app, click } = await launch('destination'))
    await click('Выбрать папку Obsidian')
    await expect(page.locator('.vault-preview')).toContainText('Понять динамику')
    await expect(page.getByText('Включить автокопирование')).toHaveCount(0)
    await click('Открыть профиль')
    await expect(page.getByRole('button', { name: 'Понять динамику', exact: true }).first()).toBeVisible()
    await click('Настройки профиля')
    await click('Obsidian')
    await page.getByText(/Вернуть профиль до восстановления/).click()
    await expect(page.getByText('С чего начнём?')).toBeVisible()
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  }
})
test('lesson · immediate send, retry with draft, selective save, route and offline HTML', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-answer-')),
    shelf = join(dir, 'Подготовка к интервью', 'Конспекты')
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow()
    const click = (name: string) =>
      page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 })
    await click('Пока только на Mac')
    await page.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain, shell, dialog }) => {
      const original = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      dialog.showSaveDialog = async () => {
        throw Error('Не должен спрашивать путь')
      }
      shell.openExternal = async (url) => {
        ;(globalThis as any).opened = url
      }
      let pending,
        attempt = 0
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models')
          return {
            connected: true,
            models: [{ slug: 'test', name: 'Test' }],
            generator: { name: 'GPT-6.2-Sol', slug: 'gpt-6.2-sol', effort: 'medium' },
          }
        if (t === 'cancel') {
          pending?.({ error: 'cancel' })
          return {}
        }
        if (t === 'ask') {
          if (d.messages[0].content.includes('Составь итог занятия'))
            return {
              answer: JSON.stringify({
                title: 'Итог по окну',
                summary: 'Верно найден инвариант',
                outcome: 2,
                repeat: 'Окно с нуля',
                days: 2,
                note: 'Граница не отступает',
                next: 'Новый пример',
              }),
            }
          if (d.purpose === 'lesson') (globalThis as any).chapter = JSON.parse(d.messages[1].content)
          if (d.purpose === 'lesson')
            return {
              answer: JSON.stringify({
                title: 'Инвариант',
                intro: 'Основы',
                sections: [{ title: 'Поиск', text: 'Ищем максимум' }],
                steps: ['Смотрим первый элемент'],
                quiz: [{ question: 'Максимум 1 и 2?', choices: ['1', '2'], correct: 1, why: '2 больше 1' }],
              }),
            }
          if (++attempt === 1) return new Promise((resolve) => (pending = resolve))
          if (d.messages.filter((m) => m.role === 'user').length !== 1) throw Error('duplicate')
          return {
            answer:
              '## 14. Краткая шпаргалка перед каждой задачей\n- [ ] Я правильно понял условие?\n- [ ] Сверить ограничения\n## Итог занятия\n' +
              ['Первая задача', 'Вторая задача', 'Время', 'Пробелы', 'Инвариант', 'Состояние']
                .map((s) => '- [x] ' + s)
                .join('\n') +
              '\n\n**Следующее занятие:** Оценка сложности',
          }
        }
        return original(e, t, d)
      })
    })
    await page.reload()
    await click('Создать предмет')
    await page.locator('[name=goal]').fill('Подготовка к интервью')
    await page.locator('dialog .primary').click()
    await click('Начать занятие')
    const box = page.getByLabel('Сообщение')
    await box.fill('Мой ответ')
    await box.press('Enter')
    await expect(page.locator('.user')).toHaveText('Мой ответ')
    await expect(box).toHaveValue('')
    await box.fill('Новый черновик')
    await page.getByTitle('Остановить').click()
    await click('Повторить запрос')
    await expect(page.locator('.user')).toHaveCount(1)
    await expect(box).toHaveValue('Новый черновик')
    await page.locator('.answer-more summary').first().click()
    await click('В маршруте: 0 из 7')
    await expect(page.locator('dialog input:checked')).toHaveCount(1)
    await expect(page.locator('dialog input').last()).toBeChecked()
    await click('Закрыть')
    await click('В маршруте: 0 из 7')
    await click('Добавить в маршрут: 1')
    await click('В маршруте: 1 из 7')
    await expect(page.locator('dialog input').last()).toBeDisabled()
    await click('Закрыть')
    await click('В конспект…')
    await click('Изменить фрагмент')
    await page.getByLabel('Фрагмент для конспекта').fill('Только главное')
    await click('Добавить в конец конспекта')
    await expect(page.locator('.notes .rich')).toHaveText('Только главное')
    await click('Фрагмент в конспекте')
    await expect(page.getByText('Этот текст уже есть в конспекте.')).toBeVisible()
    await click('Закрыть')
    await click('HTML-конспект')
    const origin = page.getByLabel('Источник главы')
    const sent = () => app.evaluate(() => (globalThis as any).chapter)
    await expect(origin).toHaveValue('lesson')
    await origin.selectOption('answer')
    await click('Создать с ИИ')
    await expect(page.locator('dialog [role=alert]')).toContainText('steps')
    expect((await sent()).source).toContain('Краткая шпаргалка')
    expect(JSON.stringify(await sent())).not.toContain('Мой ответ')
    await origin.selectOption('lesson')
    await click('Создать с ИИ')
    await expect.poll(async () => (await sent()).scope).toBe('lesson')
    expect((await sent()).source).toMatch(/Ученик: Мой ответ.*Тьютор: ## 14/s)
    expect((await sent()).source).not.toContain('Новый черновик')
    await expect(page.locator('dialog')).toContainText('GPT-6.2-Sol · medium')
    await expect(page.locator('dialog [role=alert]')).toContainText('steps')
    await page.getByText('Посмотреть или исправить полученный ответ').click()
    const raw = page.getByLabel('Полученный ответ')
    const data = JSON.parse(await raw.inputValue())
    data.steps.push('Сравниваем со вторым')
    await raw.fill(JSON.stringify(data))
    await click('Проверить без генерации')
    await expect(page.locator('dialog')).toContainText('Сохранено · Подготовка к интервью → Конспекты')
    const files = readdirSync(shelf).filter((n) => n.endsWith('.html'))
    expect(files).toHaveLength(1)
    const file = realpathSync(join(shelf, files[0]))
    await click('Открыть в браузере')
    const opened = () => app.evaluate(() => (globalThis as any).opened)
    await expect.poll(opened).toBe(pathToFileURL(file).href)
    await click('Готово')
    await click('Завершить')
    await expect(page.locator('[name=summary]')).toHaveValue('Верно найден инвариант')
    await expect(page.locator('[name=due]')).toHaveValue('Окно с нуля')
    await expect(page.locator('[name=next]')).toHaveValue('Новый пример')
    await expect(page.locator('[name=note]')).toHaveValue('Граница не отступает')
    await click('Сохранить итог')
    await expect(page.locator('.study-plan')).toContainText('0 из 2')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await expect(page.locator('.library .listitem')).toHaveCount(2)
    const results = page.locator('.library .listitem')
    await results.filter({ hasText: 'Итог занятия' }).click()
    await expect.poll(opened).not.toBe(pathToFileURL(file).href)
    expect(readFileSync(fileURLToPath(await opened()), 'utf8')).toContain('Граница не отступает')
    await results.filter({ hasText: 'Интерактивный' }).click()
    await expect.poll(opened).toBe(pathToFileURL(file).href)
    await click('Доработать с ИИ')
    await page.getByLabel('Что объяснить иначе?').fill('Нужен контрпример')
    await expect(origin).toHaveValue('lesson')
    await click('Создать новую версию')
    await expect(page.locator('dialog [role=alert]')).toContainText('steps')
    expect((await sent()).source).toContain('Мой ответ')
    expect((await sent()).previousChapter).toContain('Ищем максимум')
    await origin.selectOption('chapter')
    await click('Создать новую версию')
    await expect.poll(async () => (await sent()).scope).toBe('chapter')
    expect(JSON.stringify(await sent())).not.toContain('Мой ответ')
    await expect(page.getByRole('button', { name: 'Создать новую версию' })).toBeEnabled()
    await click('Закрыть')
    const html = readFileSync(file, 'utf-8')
    expect(html).not.toContain('Новый черновик')
    const viewer = await app.browserWindow(page)
    await viewer.evaluate((win, file) => win.loadFile(file), file)
    await click('Дальше →')
    await expect(page.locator('#count')).toHaveText('2 / 2')
    await click('1')
    await expect(page.locator('#score')).toHaveText('Верно: 0 из 1')
    await click('2')
    await expect(page.locator('#score')).toHaveText('Верно: 1 из 1')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
test('auto completion · live plan, persistence, continuation, legacy assessment', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-auto-')),
    app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const page = await app.firstWindow(),
      click = (name: string) =>
        page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 })
    await click('Пока только на Mac')
    await page.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      let n = 0
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'test', name: 'Test' }] }
        if (t !== 'ask') return orig(e, t, d)
        n++
        if (n === 1) return { answer: 'Пусть левая граница отстаёт. Как её исправить?' }
        if (n === 2) return { answer: 'Хорошо, проверим на abba.' }
        const done = n > 3,
          report = {
            plan: [
              { label: 'Объяснить правило', turn: 3 },
              { label: 'Разобрать abba', turn: done ? 5 : 0 },
            ],
            topic: done ? 100 : 60,
            finish: done,
            reason: 'Левая граница не отступает',
            mode: 'practice',
            summary: 'Инвариант проверен',
            note: 'На abba не двигаем левую границу назад.',
            outcome: 1,
          }
        return {
          answer: 'Разобрали пример.\n<forma-progress>' + JSON.stringify(report) + '</forma-progress>',
        }
      })
    })
    await page.reload()
    await click('Создать предмет')
    await page.locator('[name=goal]').fill('Алгоритмы')
    await page.locator('dialog .primary').click()
    await click('Начать занятие')
    async function send(text: string) {
      await page.getByLabel('Сообщение').fill(text)
      await page.getByTitle('Отправить', { exact: true }).click()
    }
    await send('Что у нас на сегодня?')
    await expect(page.locator('.assistant')).toHaveCount(1)
    await send('Нужен максимум из текущей и новой границы')
    await expect(page.locator('.assistant')).toHaveCount(2)
    await click('Оценить по переписке')
    await expect(page.locator('.live-plan')).toContainText('50%')
    await send('На abba граница остаётся 2, ответ 2')
    await expect(page.locator('.messages')).toContainText('Занятие завершено тьютором')
    await expect(page.locator('.messages')).not.toContainText('forma-progress')
    await expect(page.locator('.timer')).toHaveCount(0)
    await page.screenshot({ path: '.qa/automatic.png' })
    await page.reload()
    await click('Алгоритмы')
    await page
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'История', exact: true })
      .click()
    await expect(page.locator('.library .listitem')).toHaveCount(1)
    await page.locator('.listitem').filter({ hasText: 'Инвариант проверен' }).first().click({ timeout: 3000 })
    await click('Продолжить этот урок')
    await expect(page.getByLabel('Сообщение')).toBeVisible()
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
