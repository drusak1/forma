import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, writeFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('homework · teacher submission, attachments, AI wrap-up, completion, filters and persistence', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-hw-'))),
    file = join(dir, 'экзамен.txt')
  writeFileSync(file, 'PRIVATE: стр. 38')
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    const state = () => p.evaluate(() => (window as any).forma.state('personal').value)
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain, dialog, shell }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
      shell.showItemInFolder = (path) => {
        ;(globalThis as any).revealed = path
      }
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ;(globalThis as any).asks = []
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'test', name: 'Test' }] }
        if (t === 'ask') {
          ;(globalThis as any).asks.push(d.purpose || 'lesson-chat')
          if (d.purpose === 'wrapup')
            return {
              answer: JSON.stringify({
                outcome: 1,
                summary: 'Верно',
                homework: 'Напиши три новых предложения про Варшаву.',
              }),
            }
          if (d.purpose === 'homework')
            return {
              answer: JSON.stringify({ text: 'Описать выходные.', due: '', source: 'agent', done: true }),
            }
          return { answer: 'Проверим примеры.' }
        }
        return orig(e, t, d)
      })
    }, file)
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Польский')
    await p.locator('dialog .primary').click()
    await click('Начать занятие')
    const box = p.getByLabel('Сообщение', { exact: true })
    await box.fill('ДЗ: на завтра сделать упр. 4')
    await box.press('Enter')
    const dialog = p.locator('.hw-board')
    await expect(dialog.locator('textarea')).toHaveValue('на завтра сделать упр. 4')
    await expect(dialog.locator('[type=date]')).not.toHaveValue('')
    await click('Отмена')
    await expect(box).toHaveValue('ДЗ: на завтра сделать упр. 4')
    await box.press('Enter')
    await click('Прикрепить материалы')
    await expect(dialog).toContainText('экзамен.txt')
    await dialog.locator('[type=date]').fill('2020-04-04')
    await click('Сохранить задание')
    await expect(box).toHaveValue('')
    expect((await state()).chats[0].messages).toHaveLength(0)
    expect(await app.evaluate(() => (globalThis as any).asks)).toEqual([])
    await box.fill('Обсудим падежи')
    await box.press('Enter')
    await p.getByText('Проверим примеры.').waitFor()
    await click('Завершить')
    await expect(p.locator('[name=homework]')).toHaveValue(/Варшаву/)
    await click('Сохранить итог')
    await expect(p.locator('.hw-reminder').first()).toContainText('Просрочено')
    await p.reload()
    await click('Домашка')
    await expect(dialog.locator('.hw-task')).toHaveCount(2)
    await click('ИИ')
    await expect(dialog.locator('.hw-task')).toHaveCount(1)
    await expect(dialog).toContainText('Варшаву')
    await click('Преподаватель')
    await expect(dialog.locator('.hw-task')).toHaveCount(1)
    await click('экзамен.txt')
    expect(await app.evaluate(() => (globalThis as any).revealed)).toBe(file)
    await dialog.getByRole('checkbox').click()
    await expect(dialog.locator('.hw-task')).toHaveCount(0)
    await dialog.getByLabel('Статус').selectOption('done')
    await expect(dialog.getByRole('checkbox')).toBeChecked()
    await click('Закрыть')
    await p.reload()
    await expect(p.locator('.hw-reminder')).toContainText('1 не выполнено')
    await click('Домашка')
    await click('Добавить задание')
    await dialog.locator('textarea').fill('С выходными рассказ')
    await click('Извлечь задание и срок с ИИ')
    await click('Использовать')
    await click('Сохранить задание')
    const h = (await state()).subjects[0].homework
    expect(h).toHaveLength(3)
    expect(h[0]).toMatchObject({ source: 'teacher', done: false, text: 'Описать выходные.' })
    expect(h[2].done).toBe(true)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('plain language checklist and local Word import with no model preserve separate marks', async () => {
  test.skip(process.platform !== 'darwin', 'macOS textutil')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-hw-parts-')))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const { execFileSync } = await import('node:child_process')
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    const panel = p.locator('.hw-board')
    const row = panel.locator('.hw-task').first()
    await click('Пока только на Mac')
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Английский')
    await p.locator('dialog .primary').click()
    await click('Начать занятие')
    const box = p.getByLabel('Сообщение', { exact: true })
    await box.fill('надо сделать ридинг часть, врайтинг часть')
    await box.press('Enter')
    await expect(panel.locator('.hw-parts li')).toHaveCount(2)
    await click('Сохранить задание')
    await click('Домашка')
    await expect(row.getByRole('checkbox')).toHaveCount(2)
    await row.getByRole('checkbox').first().click()
    await expect(row).toContainText('1 из 2')
    await click('Закрыть')
    await p.reload()
    await expect(p.locator('.hw-reminder').first()).toContainText('1 из 2')
    await click('Домашка')
    await expect(row.getByRole('checkbox').first()).toBeChecked()
    await row.getByRole('checkbox').last().click()
    await expect(panel.locator('.hw-task')).toHaveCount(0)
    await panel.getByLabel('Статус').selectOption('done')
    await expect(row).toContainText('2 из 2')
    await row.getByRole('checkbox').first().click()
    await panel.getByLabel('Статус').selectOption('open')
    await expect(row).toContainText('1 из 2')
    const raw = join(dir, 'hw.txt')
    writeFileSync(raw, 'Reading: Unit 4\nWriting: 200 words')
    for (const ext of ['doc', 'docx']) {
      const file = join(dir, 'worksheet.' + ext)
      execFileSync('/usr/bin/textutil', ['-convert', ext, '-output', file, raw])
      await app.evaluate(({ dialog }, f) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
      }, file)
      await click('Добавить задание')
      await click('Прикрепить материалы')
      await click('Взять текст из документов')
      await expect(panel.locator('.hw-suggestion')).toContainText('Reading: Unit 4')
      await click('Использовать')
      await expect(panel.locator('.hw-parts li')).toHaveCount(2)
      await click('Сохранить задание')
      await expect(row.getByRole('checkbox')).toHaveCount(2)
      await expect(row).toContainText('Writing: 200 words')
    }
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('lesson practice · request, refine, undo, cancel and save one lesson checklist', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-practice-')))
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(6000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    const state = () => p.evaluate(() => (window as any).forma.state('personal').value)
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await app.evaluate(({ ipcMain }) => {
      const orig = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      const calls: any[] = []
      ;(globalThis as any).practice = calls
      let resolve: (v: any) => void
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'test', name: 'Test' }] }
        if (t === 'cancel') {
          resolve?.({ answer: JSON.stringify({ items: ['Не принимать поздний ответ'] }) })
          return {}
        }
        if (t !== 'ask') return orig(e, t, d)
        if (d.purpose === 'wrapup')
          return {
            answer: JSON.stringify({
              title: 'Окно',
              summary: 'Разобрали доказательство',
              outcome: 1,
              homework: 'Повтори доказательство из урока.',
            }),
          }
        if (d.purpose === 'homework') {
          const data = JSON.parse(d.messages[1].content)
          calls.push({ ...data, files: d.fileIds })
          if (data.wish === 'отмена') return new Promise((r) => (resolve = r))
          if (data.wish === 'ошибка') return { answer: 'bad' }
          return {
            answer: JSON.stringify({
              items: [
                'Найди пару по сумме.',
                'Найди два отрезка.',
                data.wish === 'сложнее' ? 'Найди три отрезка.' : 'Обработай поток чисел.',
              ],
            }),
          }
        }
        return { answer: 'Проверим решение.' }
      })
    })
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Подготовка к собеседованиям')
    await p.locator('dialog .primary').click()
    await click('Начать занятие')
    const box = p.getByLabel('Сообщение', { exact: true })
    await box.fill('Обсудим окно')
    await box.press('Enter')
    await p.getByText('Проверим решение.').waitFor()
    await click('Завершить')
    await click('Уточнить домашку')
    const wish = p.getByLabel('Что хочешь отработать?')
    const task = p.locator('[name=homework]')
    await click('Больше практики')
    await click('Переделать по пожеланию')
    await expect(task).toHaveValue(/поток/)
    await click('Вернуть прошлый вариант')
    await expect(task).toHaveValue(/доказательство/)
    await task.fill('')
    await click('Сохранить итог')
    await p.locator('.history button').first().click()
    await click('Попросить домашку')
    await click('Как на собеседовании')
    await expect(wish).toHaveValue(/3 новые задачи/)
    const request = 'Как на собеседовании, без доказательств, 3 задачи на 45 минут'
    await wish.fill(request)
    await expect(task).toHaveValue('')
    await click('Предложить задания')
    await expect(task).toHaveValue(/поток/)
    expect((await state()).subjects[0].homework || []).toHaveLength(0)
    await wish.fill('ошибка')
    await click('Переделать по пожеланию')
    await expect(p.locator('.hw-request [role=alert]')).toBeVisible()
    await expect(task).toHaveValue(/поток/)
    await wish.fill('отмена')
    await click('Переделать по пожеланию')
    await click('Отменить запрос')
    await expect(task).toBeEnabled()
    await expect(task).toHaveValue(/поток/)
    await wish.fill('сложнее')
    await click('Переделать по пожеланию')
    await expect(task).toHaveValue(/три отрезка/)
    const calls = await app.evaluate(() => (globalThis as any).practice)
    expect(calls).toHaveLength(5)
    expect(calls[1]).toMatchObject({ wish: request, goal: 'Подготовка к собеседованиям' })
    expect(calls[1].files).toBeUndefined()
    expect(calls.at(-1).previous).toContain('поток')
    await click('Сохранить задание')
    await click('Уточнить домашку')
    await click('Переделать по пожеланию')
    await expect(task).toHaveValue(/поток/)
    await click('Отмена')
    await expect(p.locator('.hw-summary')).toContainText('три отрезка')
    await click('Уточнить домашку')
    await click('Переделать по пожеланию')
    await expect(task).toHaveValue(/поток/)
    await click('Сохранить изменения')
    await p.reload()
    const db = await state()
    expect(db.subjects[0].homework).toHaveLength(1)
    expect(db.subjects[0].homework[0].items).toHaveLength(3)
    expect(db.subjects[0].homework[0].text).toContain('поток')
    expect(JSON.stringify(db)).not.toContain(request)
    await click('Домашка')
    await p.locator('.hw-checklist input').first().click()
    await click('Закрыть')
    await p.locator('.history button').first().click()
    await expect(p.locator('.hw-summary')).toBeVisible()
    await expect(p.getByText('Уточнить домашку')).toHaveCount(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
