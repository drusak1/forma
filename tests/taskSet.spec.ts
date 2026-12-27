import { test, expect, _electron as electron } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { realpathSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
test('lesson sets: independent course, 150 links, manual override, AI suggestions and no repeats', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'set-test-'))),
    subject = {
      name: 'Модели',
      id: randomUUID(),
      plans: [],
      source: '',
      goal: 'обучение',
      rule: '',
      note: '',
      steps: ['First', 'Second', 'Third'].map((title) => ({
        title,
        track: 'theory',
        done: false,
        id: randomUUID(),
      })),
    }
  const db = new DatabaseSync(join(root, 'forma.sqlite'))
  db.exec('CREATE TABLE data(name TEXT PRIMARY KEY, value TEXT NOT NULL)')
  for (const [key, value] of Object.entries({
    workspace: 'local',
    profile: 'personal',
    weeklyAuto: false,
    personal: { version: 1, subjects: [subject], chats: [], entries: [], due: [], rule: '' },
  }))
    db.prepare('insert into data values(?,?)').run(key, JSON.stringify(value))
  db.close()
  mkdirSync(join(root, 'TaskSets'))
  writeFileSync(
    join(root, 'TaskSets', 'Sample 150.md'),
    '## Source\n' +
      Array.from({ length: 150 }, (_, i) => `- [Task ${i}](https://example.org/${i})`).join('\n'),
  )
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: root } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    p.on('pageerror', (e) => console.log(e.message))
    await p.context().setOffline(true)
    await app.evaluate(({ ipcMain }) => {
      const old = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          if (JSON.stringify(d.messages).includes('example.org')) return { error: 'url' }
          const tasks = JSON.parse(d.messages[1].content).tasks
          return {
            answer: JSON.stringify({ lessons: tasks.map((v: string[]) => 1 + (Number(v[1].slice(5)) % 2)) }),
          }
        }
        return old(e, t, d)
      })
    })
    await p.reload()
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    const start = async () => {
      await click('Ассистент')
      await click('Меню чата')
      await click('Инструменты без ИИ')
      const q = p.getByLabel('Сообщение ассистенту')
      await q.fill('Распредели Sample 150 задач по урокам как ДЗ')
      await q.press('Enter')
    }
    await click('Ассистент')
    await click('Меню чата')
    await click('Инструменты без ИИ')
    await p.getByLabel('Выполнять сразу', { exact: true }).check()
    await p.getByLabel(/Распределять с ИИ в этом чате/).check()
    const query = p.getByLabel('Сообщение ассистенту')
    await query.fill('Распредели Sample 150 задач по урокам как ДЗ')
    await query.press('Enter')
    await expect(p.getByText(/добавил 150 задач по урокам/)).toBeVisible()
    await click('Отменить последнее действие')
    await p.getByLabel('Выполнять сразу', { exact: true }).uncheck()
    await click('Закрыть')
    await start()
    await p.getByText('По урокам: 0 из 150', { exact: false }).waitFor()
    await p.getByLabel('Урок для Task 0', { exact: true }).selectOption(subject.steps[2].id)
    await click('Распределить с ИИ')
    const data = () => p.evaluate(() => (window as any).forma.state('personal').value.subjects[0].homework)
    await p.getByText('По урокам: 150 из 150', { exact: false }).waitFor()
    expect(await data()).toBeFalsy()
    await click('Добавить задач: 150 · уроков: 3')
    await click('Открыть · Домашка')
    await expect(p.locator('.hw-task')).toHaveCount(5)
    expect((await data()).find((h: any) => h.lessonIds.includes(subject.steps[2].id)).text).toContain(
      'Task 0 https://example.org/0',
    )
    await p.reload()
    await start()
    await p.getByText('повторов или отмеченных: 150', { exact: false }).waitFor()
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  }
})
