import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync, realpathSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
function fixture() {
  const drawing = 'BT /F1 14 Tf 50 600 Td (Taylor series for local retrieval test) Tj ET'
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`,
  ]
  let text = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f \n'
  objs.forEach((v, i) => {
    xref += String(text.length).padStart(10, '0') + ' 00000 n \n'
    text += `${i + 1} 0 obj\n${v}\nendobj\n`
  })
  return text + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + text.length + '\n%%EOF\n'
}
test('local PDF: persistent link, preview, attach to one turn only, reject a changed page', async () => {
  test.skip(process.platform !== 'darwin', 'PDFKit')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-book-'))),
    file = join(dir, 'geometry.pdf'),
    entry = join(dir, 'mock.cjs')
  writeFileSync(file, fixture())
  writeFileSync(
    entry,
    `const openai=require(${JSON.stringify(resolve('desktop/openai.cjs'))});global.calls=[];openai.provider=()=>async (task,data)=>{
 if(task==='status')return {connected:true};if(task==='models')return {connected:true,models:[{slug:'fake',name:'Test'}]};if(task==='ask'){global.calls.push(data.messages);return {answer:'Пояснение [М1]'}};return {}}
 require(${JSON.stringify(resolve('desktop/main.cjs'))})`,
  )
  const launch = () => electron.launch({ args: [entry], env: { ...process.env, FORMA_TEST_DIR: dir } })
  let app = await launch()
  try {
    let p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Taylor')
    await p.locator('[name=name]').fill('Geometry')
    await p.locator('dialog .primary').click()
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    }, file)
    await p.getByTitle('Настройки предмета').click()
    await click('Подключить учебник PDF')
    await expect(p.locator('.source-fields')).toContainText('geometry.pdf · 1 стр.')
    await p.locator('dialog .primary').click()
    await app.close()
    app = await launch()
    p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    await click('Geometry')
    await expect(p.locator('.source-status')).toContainText('PDF: 1')
    await click('Начать занятие')
    const attach = async () => {
      await click('PDF')
      await expect(p.locator('.book-page img')).toBeVisible()
      await click('Приложить к следующему вопросу')
    }
    const send = async () => {
      await p.getByLabel('Сообщение', { exact: true }).fill('Taylor series')
      await p.getByTitle('Отправить', { exact: true }).click()
    }
    await attach()
    await p.getByLabel('Материалы для вопроса').selectOption('books')
    expect(await app.evaluate(() => (globalThis as any).calls.length)).toBe(0)
    await send()
    await expect(p.locator('.references')).toHaveCount(1)
    await expect(p.locator('.references')).toContainText('стр. PDF 1')
    await send()
    await expect(p.getByText('Пояснение [М1]', { exact: true }).last()).toBeVisible()
    await expect.poll(() => app.evaluate(() => (globalThis as any).calls.length)).toBe(2)
    const calls = await app.evaluate(() =>
      (globalThis as any).calls.map((x: unknown) => {
        const s = JSON.stringify(x)
        return [
          s.includes('data:image/png;base64,'),
          s.includes('local retrieval test'),
          s.includes('forma-book-'),
        ]
      }),
    )
    expect(calls).toEqual([
      [true, true, false],
      [false, false, false],
    ])
    await attach()
    appendFileSync(file, '\n')
    await send()
    await expect(p.getByText(/Страница недоступна или изменилась/)).toBeVisible()
    expect(await app.evaluate(() => (globalThis as any).calls.length)).toBe(2)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('lesson attachments: plan, graph and restarted chat use only the selected role', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-topic-files-'))),
    entry = join(dir, 'mock.cjs'),
    file = join(dir, 'short.md')
  writeFileSync(file, 'Study only this topic')
  writeFileSync(
    entry,
    `const ai=require(${JSON.stringify(resolve('desktop/openai.cjs'))});global.calls=[];ai.provider=()=>async (task,data)=>{
 if(task==='status')return {connected:true};if(task==='models')return {connected:true,models:[{slug:'fake',name:'Test'}]};if(task==='ask'){global.calls.push(data.messages);return {answer:'Пояснение [М1]'}};return {}}
 require(${JSON.stringify(resolve('desktop/main.cjs'))})`,
  )
  const launch = () => electron.launch({ args: [entry], env: { ...process.env, FORMA_TEST_DIR: dir } })
  let app = await launch()
  try {
    let p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await p.evaluate(() => {
      const id = crypto.randomUUID()
      ;(window as any).forma.state('personal', {
        version: 1,
        subjects: [
          {
            id,
            name: 'Course',
            goal: 'Study',
            plans: [],
            note: '',
            rule: '',
            source: 'NEVER INCLUDE',
            steps: [{ id: crypto.randomUUID(), title: 'One', track: 'Basics', done: false }],
          },
        ],
        chats: [],
        rule: '',
        entries: [],
        due: [],
      })
    })
    await p.reload()
    await click('Course')
    await click('Материалы: One')
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    }, file)
    await click('Добавить файл')
    await expect(p.locator('.lesson-resource')).toContainText('short.md')
    await p.getByLabel('Назначение: short.md').selectOption('practice')
    await expect(p.getByLabel('Назначение: short.md')).toHaveValue('practice')
    await click('Закрыть')
    await app.close()
    app = await launch()
    p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    await click('Course')
    await click('Граф обучения')
    await p.locator('.graph-view').getByRole('button', { name: 'Материалы: One', exact: true }).click()
    await expect(p.getByLabel('Назначение: short.md')).toHaveValue('practice')
    await p.keyboard.press('Escape')
    await click('Закрыть граф')
    await click('Начать занятие')
    await p.getByLabel('Материалы для вопроса').selectOption('practice')
    for (let i = 1; i <= 2; i++) {
      await p.getByLabel('Сообщение', { exact: true }).fill('Пример')
      await p.getByTitle('Отправить', { exact: true }).click()
      await expect.poll(() => app.evaluate(() => (globalThis as any).calls.length)).toBe(i)
      await expect(p.getByLabel('Материалы для вопроса')).toHaveValue('theory')
    }
    const calls = await app.evaluate(() => (globalThis as any).calls.map((x: unknown) => JSON.stringify(x)))
    expect(calls[0]).toContain('Study only this topic')
    expect(calls[1]).not.toContain('Study only this topic')
    expect(calls.join('')).not.toContain('NEVER INCLUDE')
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Obsidian import · preview, approve, reopen and send only current lesson theory', async () => {
  test.skip(process.platform !== 'darwin', 'PDFKit')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-obs-test-'))),
    folder = realpathSync(mkdtempSync(join(tmpdir(), 'forma-obsvault-'))),
    entry = join(dir, 'mock.cjs')
  writeFileSync(join(folder, '01 Geometry.md'), '---\ntags: PRIVATE\n---\nACTIVE_NOTE')
  writeFileSync(join(folder, 'Geometry solutions.txt'), 'HIDDEN_KEY')
  writeFileSync(join(folder, 'Geometry.pdf'), fixture())
  writeFileSync(join(folder, 'other.md'), 'UNRELATED_MATERIAL')
  writeFileSync(
    entry,
    `const ai=require(${JSON.stringify(resolve('desktop/openai.cjs'))});global.calls=[];ai.provider=()=>async (task,data)=>{
 if(task==='status')return {connected:true};if(task==='models')return {connected:true,models:[{slug:'fake',name:'Test'}]};if(task==='ask'){global.calls.push(data.messages);return {answer:'Пояснение [М1]'}};return {}}
 require(${JSON.stringify(resolve('desktop/main.cjs'))})`,
  )
  const launch = () => electron.launch({ args: [entry], env: { ...process.env, FORMA_TEST_DIR: dir } })
  let app = await launch()
  try {
    let p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    await click('Пока только на Mac')
    await p.getByText('С чего начнём?').waitFor()
    await p.evaluate(() => {
      const uid = () => crypto.randomUUID()
      ;(window as any).forma.state('personal', {
        version: 1,
        subjects: [
          {
            id: uid(),
            name: 'Course',
            goal: 'Learn',
            source: '',
            note: '',
            plans: [],
            rule: '',
            steps: ['Geometry', 'Other'].map((title) => ({ title, track: 'Basic', id: uid(), done: false })),
          },
        ],
        chats: [],
        entries: [],
        rule: '',
        due: [],
      })
    })
    await p.reload()
    await click('Course')
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    }, folder)
    const scan = async () => {
      await p
        .getByRole('group', { name: 'Раздел предмета' })
        .getByRole('button', { name: 'Материалы', exact: true })
        .click()
      await click('Импорт из Obsidian')
      await click('Выбрать папку с материалами')
      await expect(p.locator('.vault-item')).toHaveCount(4)
    }
    await scan()
    await expect(p.getByLabel('Роль: Geometry solutions.txt')).toHaveValue('solution')
    await expect(p.getByLabel('Добавить: Geometry.pdf')).not.toBeChecked()
    await p.locator('.vault-item').filter({ hasText: '01 Geometry.md' }).getByText('Предпросмотр').click()
    await expect(p.locator('.vault-item pre')).toHaveText('ACTIVE_NOTE')
    await click('Отмена')
    await p
      .getByRole('group', { name: 'Раздел предмета' })
      .getByRole('button', { name: 'Занятия', exact: true })
      .click()
    await click('Материалы: Geometry')
    await expect(p.locator('.lesson-resources')).toContainText('Файлы не прикреплены')
    await click('Закрыть')
    await scan()
    await click('Отметить с темой · 4')
    await click('Прикрепить · 4')
    await expect(p.locator('.vault-import')).toContainText('Добавлено файлов: 4 · тем: 2')
    await click('Готово')
    await scan()
    await expect(p.getByLabel('Добавить: Geometry.pdf')).toBeDisabled()
    await click('Отмена')
    expect(await app.evaluate(() => (globalThis as any).calls.length)).toBe(0)
    await app.close()
    app = await launch()
    p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    await click('Course')
    await click('Материалы: Geometry')
    await expect(p.locator('.lesson-resource')).toHaveCount(3)
    await click('Закрыть')
    await click('Начать занятие')
    await p.getByLabel('Сообщение', { exact: true }).fill('Пример')
    await p.getByTitle('Отправить', { exact: true }).click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).calls.length)).toBe(1)
    const body = await app.evaluate(() => JSON.stringify((globalThis as any).calls[0]))
    expect(body).toContain('ACTIVE_NOTE')
    expect(body).toContain('Taylor series for local retrieval test')
    expect(body).not.toMatch(/PRIVATE|HIDDEN_KEY|UNRELATED_MATERIAL|forma-obsvault-/)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
    rmSync(folder, { recursive: true, force: true })
  }
})

test('homework attachments: send photo and PDF only on demand; block changed files', async () => {
  test.skip(process.platform !== 'darwin', 'PDFKit')
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'forma-hw-pdf-'))),
    file = join(dir, 'exercise.pdf'),
    image = join(dir, 'photo.png'),
    entry = join(dir, 'stub.cjs')
  writeFileSync(file, fixture())
  writeFileSync(
    image,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lZUAAAAASUVORK5CYII=',
      'base64',
    ),
  )
  writeFileSync(
    entry,
    `const openai=require(${JSON.stringify(resolve('desktop/openai.cjs'))});global.calls=[];openai.provider=()=>async (task,data)=>{
 if(task==='status')return {connected:true};if(task==='models')return {connected:true,models:[{slug:'fake',name:'Test'}]};if(task==='ask'){global.calls.push(data.messages);return {answer:JSON.stringify({text:'Ряд Тейлора: пример 2',due:'2027-01-02'})}};return {}}
 require(${JSON.stringify(resolve('desktop/main.cjs'))})`,
  )
  const app = await electron.launch({ args: [entry], env: { ...process.env, FORMA_TEST_DIR: dir } })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(5000)
    const click = (name: string) => p.getByRole('button', { name, exact: true }).first().click()
    const calls = () => app.evaluate(() => (globalThis as any).calls)
    await click('Пока только на Mac')
    await click('Создать предмет')
    await p.locator('[name=goal]').fill('Математика')
    await p.locator('dialog .primary').click()
    await app.evaluate(
      ({ dialog }, files) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files })
      },
      [file, image],
    )
    await click('Домашка')
    await click('Добавить задание')
    await click('Прикрепить материалы')
    await p.getByText('photo.png', { exact: true }).waitFor()
    expect(await calls()).toEqual([])
    await click('Извлечь задание и срок с ИИ')
    await click('Использовать')
    const request = await calls()
    expect(request).toHaveLength(1)
    expect(request[0][1].content[1].text).toContain('Taylor series')
    expect(request[0][1].content[2].image_url).toMatch(/^data:image\/png;base64,/)
    expect(JSON.stringify(request)).not.toContain(dir)
    await expect(p.locator('.hw-board [type=date]')).toHaveValue('2027-01-02')
    await click('Сохранить задание')
    appendFileSync(file, 'changed')
    await click('Изменить')
    await click('Извлечь задание и срок с ИИ')
    await expect(p.locator('.hw-board [role=alert]')).toContainText('изменился')
    expect(await calls()).toHaveLength(1)
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
