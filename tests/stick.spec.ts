import { test, expect, _electron as electron } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { realpathSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
test('STICK: confirm cited suggestion, verify on request only, recover from malformed grade, persist assisted score', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'forma-stick-')))
  const subject = { id: randomUUID(), name: 'PL', plans: [], source: '', goal: '', rule: '', note: '' }
  const quote = 'После od нужен родительный падеж.'
  const chat = {
    id: randomUUID(),
    subject: subject.id,
    title: 'Rekcja',
    date: '2025-01-01',
    draft: '',
    outcome: 1,
    messages: [
      { role: 'user', content: 'PRIVATE_CHAT' },
      { role: 'assistant', content: quote },
    ],
    concepts: [{ term: 'zależeć od', definition: 'Зависеть от', quote, turn: 2, section: 'Рекция' }],
  }
  const db = new DatabaseSync(join(root, 'forma.sqlite'))
  db.exec('CREATE TABLE data(name TEXT PRIMARY KEY, value TEXT NOT NULL)')
  for (const [k, v] of Object.entries({
    workspace: 'local',
    weeklyAuto: false,
    model: 'fake',
    profile: 'personal',
    personal: {
      version: 1,
      subjects: [subject],
      chats: [chat],
      entries: [],
      due: [],
      rule: '',
      journal: {
        days: { '2025-01-01': { text: 'PRIVATE_DIARY' } },
        cards: [
          {
            id: randomUUID(),
            date: '2025-01-01',
            subject: subject.id,
            term: 'dopełniacz',
            definition: 'Родительный падеж',
          },
        ],
      },
    },
  }))
    db.prepare('INSERT INTO data VALUES(?,?)').run(k, JSON.stringify(v))
  db.close()
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: root } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(6500)
    await p.context().setOffline(true)
    await app.evaluate(({ ipcMain }) => {
      const old = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      let count = 0
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t !== 'ask') return old(e, t, d)
        if (d.purpose !== 'stick' || JSON.stringify(d.messages).includes('PRIVATE_'))
          return { error: 'unexpected' }
        const { step } = JSON.parse(d.messages[1].content)
        if (step === 'grade' && !count++) return { answer: 'broken' }
        return {
          answer: JSON.stringify({
            text:
              step === 'question'
                ? 'Какой падеж после bez?'
                : step === 'hint'
                  ? 'Вспомни управление предлога.'
                  : 'Верно.',
            score: step === 'grade' ? 2 : null,
          }),
        }
      })
    })
    const button = (name: string) => p.getByRole('button', { name, exact: true }),
      read = () => p.evaluate(() => (window as any).forma.state('personal').value)
    await p.reload()
    await button('Знания и ошибки').click()
    await p.getByText(/Предложенные понятия/).click()
    await expect(p.getByText(quote, { exact: true })).toBeVisible()
    await button('В базу и повторение').click()
    await expect.poll(async () => (await read()).journal.cards.length).toBe(2)
    await p.reload()
    await button('Вспомнить').click()
    await button('Новый пример с ИИ').click()
    await p.getByText('Какой падеж после bez?').waitFor()
    await p.getByLabel('Попытка по памяти').fill('родительный')
    await button('Проверить с ИИ').click()
    await p.getByText(/Интервал не изменился/).waitFor()
    expect((await read()).journal.ratings).toBeUndefined()
    await button('Одна подсказка').click()
    await p.getByText(/Вспомни управление/).waitFor()
    await button('Проверить с ИИ').click()
    await button('Принять оценку · С опорой').click()
    await p.reload()
    await p
      .getByText(/На сегодня достаточно/)
      .first()
      .waitFor()
    const result = await read()
    expect(result.journal.ratings).toMatchObject([{ score: 1, ai: true }])
    expect(result.chats[0].outcome).toBe(1)
    expect(result.journal.cards).toHaveLength(2)
    expect(JSON.stringify(result)).not.toContain('Какой падеж после bez?')
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  }
})
