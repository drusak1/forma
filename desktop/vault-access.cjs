// A local grant for the actual Obsidian vault containing the paired workspace.
// Neither the renderer nor the model supplies the root or any absolute path.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { digest } = require('./books.cjs')
const setting = 'operator-vault-read-v1'
function candidate(db, base) {
  try {
    if (db.get('profile') !== 'personal' || db.get('workspace') !== 'folder') return
    const workspace = db.get('folder'),
      paired = db.get('portable')
    if (!workspace || !paired?.auto || paired.dir !== workspace || !path.isAbsolute(workspace)) return
    const dir = path.dirname(workspace)
    if (
      [os.homedir(), path.parse(dir).root, base].includes(dir) ||
      dir.startsWith(base + path.sep) ||
      base.startsWith(dir + path.sep)
    )
      return
    const identity = [dir, workspace, path.join(dir, '.obsidian')].map((f) => {
      const st = fs.lstatSync(f)
      if (!st.isDirectory() || fs.realpathSync(f) !== f) throw Error('root')
      return [f, st.dev, st.ino, st.birthtimeMs]
    })
    return { dir, key: digest(JSON.stringify(identity)) }
  } catch {
    return undefined
  }
}
// Skip common sensitive paths before descending, including during full-text search.
// These safeguards supplement (not replace) the user's explicit opt-in.
function restricted(name) {
  return /(?:^|[^\p{L}])(?:личн|приват|дневник|ежедневник|бюджет|финанс|семь[яией]|семейн|парол|секрет|здоров|oura|вишлист|wishlist|ассистент|привычки|планы(?:$|[^\p{L}])|plans(?:$|[^\p{L}])|private|personal|diary|journal|daily notes|budget|financ|family|password|credential|secret|health)/iu.test(
    name.normalize('NFKC'),
  )
}
// Apply the same exclusions to direct selections, nested files and pre-existing grants.
function sensitive(file) {
  if (!file) return false
  const parts = file
    .normalize('NFKC')
    .replace(/^\/private\/(?:var|tmp)\//, '/')
    .split(path.sep)
  const leaf = parts.pop() || ''
  // A topic in the middle of a textbook title isn't a private folder.
  const checkName = /^[\p{L}\p{N}]{2,12} — .+\.(md|txt|pdf)$/iu.test(leaf)
    ? leaf.replace(/(?<= — .*?)\b(?:health|family)\b/giu, 'topic')
    : leaf
  return (
    parts.some(restricted) ||
    restricted(checkName) ||
    /^Forma(?:-[a-f0-9-]{36})?\.(?:md|json|sqlite)$/iu.test(leaf)
  )
}
module.exports = { candidate, setting, restricted, sensitive }
