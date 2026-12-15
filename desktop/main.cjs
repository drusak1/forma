const { app, BrowserWindow, ipcMain, powerMonitor, dialog, shell, safeStorage, session } = require('electron')
const path = require('node:path'),
  fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { store, noteFile } = require('./storage.cjs')
const { materials, attachSources } = require('./materials.cjs')
const { workspace } = require('./workspace.cjs')
const { portable } = require('./portable.cjs')
const { parseLesson } = require('./lesson.cjs')
const { library } = require('./library.cjs')
const { provider } = require('./openai.cjs')
if (!app.isPackaged && process.env.FORMA_TEST_DIR) app.setPath('userData', process.env.FORMA_TEST_DIR)
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let win,
    db,
    backup,
    space,
    restoring = false
  const entry = path.join(__dirname, '../dist/index.html')
  function open() {
    win = new BrowserWindow({
      width: 1360,
      height: 910,
      minWidth: 930,
      minHeight: 660,
      title: 'Forma',
      backgroundColor: '#fafbfe',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e, url) => {
      if ((e.url || url) !== pathToFileURL(entry).href) e.preventDefault()
    })
    win.on('closed', () => {
      db.pause()
      space.finish()
      win = null
    })
    win.webContents.on('did-navigate', () => {
      restoring = false
    })
    win.loadFile(entry)
  }
  function valid(ev) {
    return ev.senderFrame === win?.webContents.mainFrame && ev.senderFrame.url === pathToFileURL(entry).href
  }
  app.whenReady().then(() => {
    db = store(path.join(app.getPath('userData'), 'forma.sqlite'))
    db.pause()
    backup = portable(db, (warning) => {
      if (win && !win.isDestroyed()) win.webContents.send('backup-warning', warning)
    })
    space = workspace(db, backup)
    space.boot()
    const sources = materials(db)
    const tick = async () => {
      if (space.prompt || restoring || db.get('profile') === 'demo') return
      for (const { id } of db.get('personal')?.subjects || []) await sources.refresh(id).catch(() => {})
    }
    void tick()
    const polling = setInterval(tick, 60 * 60000)
    polling.unref()
    powerMonitor.on('resume', tick)
    app.once('will-quit', () => {
      clearInterval(polling)
      powerMonitor.removeListener('resume', tick)
    })
    const ai = provider(db, {
      safeStorage,
      shell,
      progress: (size) => {
        if (win && !win.isDestroyed()) win.webContents.send('generation-size', size)
      },
    })
    session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false))
    ipcMain.on('state', (ev, key, payload) => {
      if (valid(ev) && key === 'startup' && payload === undefined) {
        ev.returnValue = {
          value: { prompt: space.prompt, folder: space.folderMode(), warning: space.warning },
        }
        return
      }
      if (!valid(ev) || !['personal', 'demo', 'profile', 'folder', 'model'].includes(key)) {
        ev.returnValue = { error: true }
        return
      }
      try {
        if (payload !== undefined && key !== 'folder') {
          if (space.prompt || (restoring && key === 'personal')) {
            ev.returnValue = { value: false, error: true }
            return
          }
          db.set(key, payload)
          if (key === 'personal' || key === 'model') backup.schedule()
        }
        ev.returnValue = { value: payload === undefined ? db.get(key) : true }
      } catch {
        ev.returnValue = { error: true }
      }
    })
    ipcMain.handle('action', async (ev, task, data) => {
      if (!valid(ev)) return { error: 'Недоступно' }
      try {
        if (task === 'link') {
          const url = new URL(data)
          if (url.protocol === 'https:' && !url.username && !url.password) await shell.openExternal(url.href)
          return {}
        }
        if (task === 'workspace') {
          if (data?.op === 'pick') {
            if (!space.prompt) return { error: 'Открой настройку хранилища.' }
            const res = await dialog.showOpenDialog(win, {
              properties: ['openDirectory', 'createDirectory'],
              title: 'Выбери папку Forma внутри Obsidian',
            })
            if (res.canceled) return {}
            const selected = fs.realpathSync(res.filePaths[0])
            if (selected === fs.realpathSync(app.getPath('userData')))
              return {
                error: 'Это служебная папка приложения. Выбери отдельную папку Forma внутри Obsidian.',
              }
            return space.pick(selected)
          }
          const result = space.handle(data?.op, data?.key)
          if (result.restored || (data?.op === 'change' && result.startup)) {
            restoring = true
            win.webContents.reload()
          }
          return result
        }
        if (space.prompt) return { error: 'Выбери хранилище' }
        if (db.get('profile') === 'demo') return { error: 'Недоступно в демо' }
        if (task === 'materials') {
          try {
            const { id, op } = data
            if (op === 'status') return { sources: sources.status(id) }
            if (op === 'save') return { sources: await sources.configure(id, data) }
            if (op === 'folder' || op === 'file') {
              const res = await dialog.showOpenDialog(
                win,
                op === 'folder'
                  ? {
                      title: 'Папка материалов предмета в Obsidian',
                      properties: ['openDirectory'],
                    }
                  : {
                      title: 'Документ на Mac или в Google Drive',
                      properties: ['openFile'],
                      filters: [{ name: 'Word или текст', extensions: ['docx', 'doc', 'txt', 'md'] }],
                    },
              )
              if (res.canceled) return {}
              return { picked: await sources.pick(id, op, res.filePaths[0]) }
            }
            return { error: 'Неизвестный источник.' }
          } catch (e) {
            return {
              error: e.friendly
                ? e.message
                : 'Не удалось прочитать материалы. Проверь доступ к папке или документу и подключение к сети.',
            }
          }
        }
        if (
          task === 'ask' &&
          data.materialSubject &&
          db.get('personal')?.subjects.some((s) => s.id === data.materialSubject)
        ) {
          const extra = await sources.context(
            data.materialSubject,
            String(data.materialQuery || '').slice(-1200),
          )
          if (extra) data.messages = attachSources(data.messages, extra)
        }
        if (task === 'lesson-preview') {
          try {
            return { lesson: parseLesson(data) }
          } catch (e) {
            return { error: e.message }
          }
        }
        if (task === 'readings' || task === 'reading-open' || task === 'reading-source') {
          const subject = db.get('personal')?.subjects.find((s) => s.id === data?.subject)
          if (!subject || (task === 'reading-open' && !data.id)) return { error: 'Конспект не найден.' }
          try {
            const root = space.folderMode() ? db.get('folder') : fs.realpathSync(app.getPath('userData'))
            const { items, dir, selected, error } = library(
              root,
              subject,
              task === 'readings' ? undefined : data.id,
            )
            if (task === 'reading-source') {
              if (!selected) return { error: 'Материал не найден' }
              const source =
                subject.readings?.find((r) => r.id === data.id)?.body ??
                fs
                  .readFileSync(selected, 'utf8')
                  .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
                  .replace(/<[^>]*>/g, ' ')
                  .replace(/&lt;/g, '<')
                  .replace(/&gt;/g, '>')
                  .replace(/&amp;/g, '&')
                  .replace(/\s+/g, ' ')
                  .trim()
              if (!source || source.length > 60000)
                return { error: 'Не удалось получить текст или он больше 60 000 символов.' }
              return { value: source }
            }
            if (selected) {
              try {
                await shell.openExternal(pathToFileURL(selected).href)
              } catch {
                return { error: 'Не удалось запустить браузер.' }
              }
            }
            return { items, dir, error }
          } catch {
            return { error: 'Не удалось открыть библиотеку. Проверь доступ к папке конспектов.' }
          }
        }
        if (task === 'backup') {
          if (!['status', 'enable', 'undo'].includes(data?.op)) return { error: 'Неизвестная команда' }
          const result = backup.handle(data.op, data)
          if (result.restored) {
            db.set('workspace', 'local')
            db.set('folder', null)
            restoring = true
            win.webContents.reload()
          }
          return result
        }
        if (task === 'note') return noteFile(db.get('folder'), data.id, data.base, data.text)
        return await ai(task, data)
      } catch {
        return { error: 'Нет доступа к папке или файлу. Локальная версия сохранена.' }
      }
    })
    powerMonitor.on('suspend', () => {
      db.pause()
      if (!space.prompt) backup.flush()
      win?.webContents.send('pause')
    })
    open()
    app.on('activate', () => {
      if (!win) open()
    })
  })
  app.on('second-instance', () => win?.focus())
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    db?.pause()
    space?.finish()
    db?.close()
  })
}
