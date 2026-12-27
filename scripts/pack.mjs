import { packager } from '@electron/packager'
import { rmSync, mkdirSync, cpSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const pkg = JSON.parse(readFileSync('package.json'))
const version = JSON.parse(readFileSync('node_modules/electron/package.json')).version
const stage = '.stage'
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage)
for (const name of ['desktop', 'dist', 'node_modules/jose', 'node_modules/zod', 'node_modules/jsonrepair'])
  cpSync(name, `${stage}/${name}`, {
    recursive: true,
    filter: (src) => !/(?:^|\/)client_secret[^/]*\.json$/i.test(src),
  })
const { devDependencies, overrides, ...manifest } = pkg
writeFileSync(stage + '/package.json', JSON.stringify(manifest))
const [dir] = await packager({
  dir: stage,
  out: 'release',
  name: 'Forma',
  appBundleId: 'dev.forma.learning',
  appCategoryType: 'public.app-category.education',
  platform: 'darwin',
  arch: 'arm64',
  electronVersion: version,
  overwrite: true,
  prune: false,
  asar: true,
  icon: 'public/Forma.icns',
  osxSign: false,
})
const bundle = dir + '/Forma.app'
execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle])
execFileSync('codesign', ['--verify', '--deep', '--strict', bundle])
console.log(bundle)
