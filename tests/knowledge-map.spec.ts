import { test, expect, _electron as electron } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
test('knowledge graph · cross-subject links persist, navigation and new practice stay local', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-map-'))),
    db = new DatabaseSync(join(dir, 'forma.sqlite'))
  const subjects = ['Математика', 'Модели'].map((name) => ({
    id: randomUUID(),
    name,
    plans: [],
    source: '',
    goal: name,
    rule: '',
    note: '',
  }))
  const cards = ['Производная', 'Оптимизация'].map((term, i) => ({
    id: randomUUID(),
    subject: subjects[i].id,
    date: '2025-01-01',
    term,
    definition: 'Описание ' + term,
  }))
  db.exec('CREATE TABLE data(name TEXT PRIMARY KEY, value TEXT NOT NULL)')
  for (const [k, v] of Object.entries({
    workspace: 'local',
    weeklyAuto: false,
    profile: 'personal',
    personal: { version: 1, subjects, chats: [], entries: [], due: [], rule: '', journal: { cards } },
  }))
    db.prepare('insert into data values(?,?)').run(k, JSON.stringify(v))
  db.close()
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    await p.context().setOffline(true)
    const btn = (name: string) => p.getByRole('button', { name, exact: true }),
      click = (name: string) => btn(name).click(),
      node = (title: string) => p.locator('.km-node').filter({ hasText: title })
    const state = () => p.evaluate(() => (window as any).forma.state('personal').value)
    const open = async () => {
      await click('Знания и ошибки')
      await click('Граф знаний')
      await expect(btn('В Obsidian')).toHaveCount(0)
      await node('Математика').click()
      await node('Производная').click()
    }
    await open()
    await expect(p.locator('.km-info')).toContainText('Описание Производная')
    await click('Связать с…')
    await p.locator('dialog[open] select').selectOption({ index: 1 })
    await p.getByLabel('Как они связаны?').fill('Нужна для спуска')
    await click('Сохранить связь')
    await expect(node('Оптимизация')).toBeVisible()
    expect((await state()).journal.connections).toHaveLength(1)
    await p.reload()
    await open()
    await node('Оптимизация').click()
    await expect(p.locator('.km-info')).toContainText('Нужна для спуска')
    await click('Назад')
    p.once('dialog', (d) => d.accept())
    await click('Убрать связь')
    await expect(node('Оптимизация')).toHaveCount(0)
    expect((await state()).journal.connections).toHaveLength(0)
    await click('Начать практику')
    await expect(p.getByLabel('Сообщение', { exact: true })).toHaveValue(/Производная/)
    expect((await state()).chats[0].messages).toHaveLength(0)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
