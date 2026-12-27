import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('paper annotations · precise excerpts, inline guide, confirmed Crossref, reopen and remove', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'forma-pins-')),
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
      const log = ((globalThis as any).calls = [] as string[])
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'article' && d.op === 'search') {
          log.push(JSON.stringify(d))
          return {
            papers: [{ title: 'Attention paper', authors: 'Author', url: 'https://doi.org/10.1000/test' }],
          }
        }
        if (t === 'ask') {
          const row = JSON.parse(d.messages[1].content)
          log.push(row.quote)
          if (row.question.includes('JSON'))
            return {
              answer: JSON.stringify([
                { quote: 'Masked attention', title: 'Маскирование', body: 'Ограничивает доступ к будущему.' },
                { quote: 'invented', title: 'Fake', body: 'fake' },
              ]),
            }
          return { answer: row.question.includes('гайд') ? 'Шаг 1. Проверь маску.' : 'Пояснение к термину.' }
        }
        return orig(e, t, d)
      })
    })
    const calls = () => app.evaluate(() => (globalThis as any).calls)
    await p.reload()
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('ML')
    await p.locator('dialog .primary').click()
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await click('Статьи предмета')
    await p.getByLabel('Название статьи').fill('Methods')
    await p.getByText('Вставить текст').click()
    const body = 'PRIVATE Masked attention and other details. PRIVATE'
    await p.getByLabel('Текст статьи').fill('x'.repeat(3799) + '\n' + body)
    await click('Добавить текст')
    await p.getByTitle('Следующий фрагмент').click()
    const box = p.getByLabel('Исходный фрагмент')
    await box.focus()
    await box.evaluate((el: HTMLTextAreaElement) => {
      el.setSelectionRange(8, 24)
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    })
    await expect(p.locator('.reader blockquote')).toHaveText('Masked attention')
    expect(await calls()).toEqual([])
    await click('Отметить важное')
    await expect(p.locator('.pin-card')).toHaveCount(1)
    await expect(p.locator('.marked-paper')).toHaveText(body)
    await expect(p.locator('.pin-card')).toContainText('Ограничивает')
    await click('Свернуть все')
    await p.locator('.marked-paper mark').click()
    await click('Создать гайд')
    await expect(p.locator('.pin-card')).toHaveCount(2)
    await expect(p.locator('.pin-rail')).toContainText('Шаг 1')
    await p.locator('.marked-paper').evaluate((el) => {
      const r = document.createRange()
      r.setStart(el.querySelector('mark')!.firstChild!, 7)
      r.setEnd(el.lastChild!, 10)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(r)
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    })
    await expect(p.locator('.reader blockquote')).toHaveText('attention and other')
    await click('Объяснить')
    await expect(p.locator('.pin-card')).toHaveCount(3)
    await click('Найти ссылку')
    await expect(p.getByLabel('Запрос в Crossref')).toHaveValue('attention and other')
    expect(await calls()).toEqual(['Masked attention', 'Masked attention', 'attention and other'])
    await p.getByLabel('Запрос в Crossref').fill('attention')
    await click('Искать в Crossref')
    await click('Закрепить ссылку')
    await expect(p.locator('.pin-card')).toHaveCount(4)
    expect(JSON.parse((await calls())[3])).toEqual({ op: 'search', query: 'attention' })
    await p.getByTitle('Предыдущий фрагмент').click()
    await p.reload()
    await click('ML')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Материалы', exact: true })
      .click()
    await click('Читать · Methods')
    await click('Все пометки · 4')
    await p.getByLabel('Поиск по пометкам').fill('маску')
    await p.locator('.pin-index button').click()
    await expect(p.getByLabel('Место чтения')).toHaveValue('1')
    await expect(p.locator('.pin-card.current')).toContainText('Шаг 1')
    p.once('dialog', (d) => d.accept())
    await click('Убрать')
    await expect(p.locator('.pin-card')).toHaveCount(3)
    await click('Текст без пометок')
    await expect(box).toHaveValue(body)
    await click('Показать пометки')
    await p.locator('.pin-label').first().click()
    await click('Снять выделение')
    await expect(p.locator('.article-guide')).toContainText('текущий фрагмент')
    await expect(p.getByRole('button', { name: 'Объяснить', exact: true })).toBeDisabled()
    await click('Весь фрагмент')
    await click('Отметить важное')
    await expect(p.locator('.pin-card.current')).toContainText('Маскирование')
    expect((await calls())[4]).toEqual(body)
    await expect(p.locator('.pin-card')).toHaveCount(3)
    await click('Разобрать')
    await click('Закрепить у цитаты')
    await expect(p.locator('.pin-card.current')).toContainText('Ответ · ИИ')
    expect((await calls()).length).toBe(6)
    await expect(p.locator('.marked-paper')).toHaveText(body)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
