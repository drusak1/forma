// Local lists are plain data, never executable code or instructions.
const fs = require('node:fs/promises'),
  path = require('node:path')
module.exports = async function taskSets(root, data) {
  const dir = path.join(root, 'TaskSets')
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  if (!(await fs.lstat(dir)).isDirectory()) throw Error('dir')
  const names = (await fs.readdir(dir, { withFileTypes: true }))
    .filter((f) => f.isFile() && /\.(md|txt)$/i.test(f.name))
    .map((f) => f.name)
    .sort()
  if (data.op === 'list') return { setNames: names }
  if (data.op === 'read' && names.includes(data.name)) {
    const file = path.join(dir, data.name)
    if ((await fs.lstat(file)).size > 800000) return { error: 'Слишком большой файл.' }
    return { value: await fs.readFile(file, 'utf8') }
  }
  if (
    data.op === 'save' &&
    typeof data.text === 'string' &&
    data.text.trim() &&
    data.text.length <= 200000 &&
    typeof data.name === 'string' &&
    /^[\p{L}\d _+.-]{1,80}$/u.test(data.name) &&
    !data.name.startsWith('.')
  ) {
    const file = data.name + '.md'
    try {
      await fs.writeFile(path.join(dir, file), data.text, { flag: 'wx', mode: 0o600 })
      return { setNames: [...names, file] }
    } catch {
      return { error: 'Не удалось сохранить. Выбери другое имя.' }
    }
  }
  return { error: 'Проверь имя и содержимое подборки.' }
}
