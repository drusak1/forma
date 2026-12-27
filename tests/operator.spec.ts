import { createHash } from 'node:crypto'
import { test, expect, _electron as electron } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { realpathSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
test('agent: vault, multi-step plan, retry, verified assignment and schedule, context only until close', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'forma-operator-'))),
    vault = realpathSync(mkdtempSync(join(tmpdir(), 'example-vault-')))
  const subject = {
    name: 'Модели',
    id: randomUUID(),
    plans: [],
    source: '',
    goal: 'обучение',
    rule: '',
    note: '',
    steps: [{ id: randomUUID(), track: 'ML', title: 'Regression', done: false }],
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
  const key = 'operator-history:' + createHash('sha256').update('local').digest('hex')
  const legacy = JSON.stringify([{ q: 'LEGACY_QUESTION', a: 'LEGACY_REPLY' }])
  db.prepare('INSERT INTO data VALUES(?,?)').run(key, legacy)
  db.close()
  mkdirSync(join(vault, 'ML'))
  writeFileSync(join(vault, 'ML', 'Lecture 1.md'), 'Regression')
  writeFileSync(join(vault, 'ML', 'Practice.md'), '1. Fit a model\n2. Validate it')
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FORMA_TEST_DIR: root } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(7500)
    await p.context().setOffline(true)
    await app.evaluate(({ ipcMain, dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
      const old = (ipcMain as any)._invokeHandlers.get('action')
      ipcMain.removeHandler('action')
      ipcMain.handle('action', (e, t, d) => {
        if (t === 'status') return { connected: true }
        if (t === 'models') return { connected: true, models: [{ slug: 'fake', name: 'Test' }] }
        if (t === 'ask') {
          const s = JSON.parse(d.messages[1].content)
          const reply = (obj: unknown) => ({ answer: JSON.stringify(obj) })
          if (JSON.stringify(d.messages).includes('LEGACY_')) return { error: 'Legacy transcript exposed' }
          if (d.messages[1].content.includes(dir)) return { error: 'Path exposed' }
          if (s.review) return reply({ ok: true })
          if (s.request === 'Увеличь два занятия до часа')
            return reply({
              actions: [{ op: 'schedule', course: 1, minutes: 60, days: 2, weeks: 1, next: true }],
            })
          if (s.request === 'Новый чат?')
            return reply({ answer: s.history.length === 0 ? 'Чистый контекст' : 'Старый контекст' })
          if (s.request === 'А что мы сделали?')
            return reply({
              answer: s.history.some((v: { a: string }) => v.a.includes('Сохранено и проверено'))
                ? 'Помню прошлое назначение'
                : 'нет истории',
            })
          if (!s.results.length)
            return reply({
              plan: ['Проверить источники'],
              tools: [
                { tool: 'course', course: 1 },
                { tool: 'search', q: 'ML' },
              ],
            })
          if (s.results.length === 2) return reply({ tools: [{ tool: 'read', file: 2 }] })
          if (!s.results[2].result.snippet.includes('Fit a model')) return { error: 'Missing text' }
          return reply({
            actions: [
              { op: 'schedule', course: 1, minutes: 20, days: 2, weeks: 1, next: true },
              { op: 'file', file: 1, course: 1, lesson: 1, role: 'theory' },
              { op: 'file', file: 2, course: 1, lesson: s.results.at(-1).error ? 1 : 99, role: 'practice' },
            ],
          })
        }
        return old(e, t, d)
      })
    }, vault)
    await p.reload()
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    const ask = async (q: string) => {
      const box = p.getByLabel('Сообщение ассистенту')
      await box.fill(q)
      await box.press('Enter')
    }
    const state = () => p.evaluate(() => (window as any).forma.state('personal').value)
    await click('Ассистент')
    await expect(p.getByLabel('Сообщение ассистенту')).toBeVisible()
    await expect(p.locator('.operator').getByRole('checkbox')).toHaveCount(0)
    await click('Меню чата')
    await click('Выбрать папку Obsidian')
    await click('Меню чата')
    await p.getByLabel(/Разрешить ИИ читать/).check()
    await ask('Найди материалы ML, назначь ДЗ и поставь два занятия')
    await expect(p.getByText('Сохранить изменения?')).toBeVisible()
    expect((await state()).subjects[0].homework).toBeUndefined()
    await ask('да')
    await expect(p.getByText(/Сохранено и проверено в Forma/)).toBeVisible()
    const data = await state()
    expect(data.subjects[0].homework[0].items).toHaveLength(2)
    expect(data.schedules[0].slots).toHaveLength(2)
    await ask('А что мы сделали?')
    await expect(p.getByText(/Помню прошлое назначение/)).toBeVisible()
    await click('Закрыть')
    await click('Ассистент')
    await expect(p.getByText('Чем помочь?')).toBeVisible()
    await expect(p.getByText(/Помню прошлое назначение|LEGACY_/)).toHaveCount(0)
    await click('Меню чата')
    await expect(p.getByText('Выбрать папку Obsidian')).toBeVisible()
    await expect(p.getByLabel(/Разрешить ИИ читать/)).not.toBeChecked()
    await ask('Новый чат?')
    await expect(p.getByText('Чистый контекст')).toBeVisible()
    await click('Меню чата')
    await click('Очистить диалог')
    await expect(p.getByText('Чем помочь?')).toBeVisible()
    await ask('Новый чат?')
    await expect(p.getByText('Чистый контекст')).toBeVisible()
    await p.reload()
    await click('Ассистент')
    await expect(p.getByText('Чем помочь?')).toBeVisible()
    await ask('Новый чат?')
    await expect(p.getByText('Чистый контекст')).toBeVisible()
    expect(await state()).toEqual(data)
    await ask('Увеличь два занятия до часа')
    await expect(p.getByText('Сохранить изменения?')).toBeVisible()
    await expect(p.locator('.operator')).toContainText('продлить до 60 мин')
    expect(await state()).toEqual(data)
    await ask('да')
    await expect(p.getByText(/Сохранено и проверено в Forma/)).toBeVisible()
    expect((await state()).schedules[0].slots).toEqual(
      data.schedules[0].slots.map((t: object) => ({ ...t, minutes: 60 })),
    )
    const chk = new DatabaseSync(join(root, 'forma.sqlite'), { readOnly: true })
    expect(
      chk
        .prepare("select value from data where name like 'operator-history:%'")
        .all()
        .map((row) => row.value),
    ).toEqual([legacy])
    const row = chk
      .prepare('select value from data where name=?')
      .get(`lesson-files:${subject.id}:${subject.steps[0].id}`)
    expect(JSON.parse(row?.value as string).map((x: { role: string }) => x.role)).toEqual([
      'theory',
      'practice',
    ])
    chk.close()
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true })
    rmSync(vault, { recursive: true, force: true })
  }
})
