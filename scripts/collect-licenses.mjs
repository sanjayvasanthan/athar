/**
 * Copies the licence texts of everything that ships in Athar into build/licenses/, so they are inside the installed
 * application: the fonts' SIL Open Font License, and the MIT, ISC, BSD and Apache licences of the libraries, all ask
 * for it.
 *
 *   <font>-LICENSE.txt     one file for each bundled font
 *   electron-LICENSE.txt   Electron (its own build adds LICENSES.chromium.html for what is inside it)
 *   LIBRARIES.txt          every library compiled into the app, with the libraries those use
 *
 * The libraries are worked out from what the source imports, so a new one is never forgotten. If one has no licence
 * text this stops with an error: put the text from its official repository in build/license-texts/ and list it below.
 *
 * Run automatically by `npm run dist`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const modules = join(root, 'node_modules')
const target = join(root, 'build', 'licenses')

/** Packages published without their licence text: the text from the project's repository. */
const SUPPLIED = [[/^@tiptap\//, 'tiptap.txt']]

/** Other projects' code inside a library's own files, where its package.json does not say so. */
const INSIDE = {
  'pdfjs-dist': [['OpenJPEG, inside PDF.js (BSD-2-Clause)', 'openjpeg.txt']],
  docx: [['Node.js events and stream-browserify, inside docx (MIT)', 'node-streams.txt']]
}

/** Every package the application's own source imports. */
function importedPackages() {
  const names = new Set()
  for (const file of readdirSync(join(root, 'src'), { recursive: true })) {
    if (!/\.(tsx?|css)$/.test(file)) continue
    const source = readFileSync(join(root, 'src', file), 'utf8')
    for (const [, path] of source.matchAll(/(?:from|import|import\()\s*['"]([^'"]+)['"]/g)) {
      const name = path.split('/').slice(0, path.startsWith('@') ? 2 : 1).join('/')
      if (!path.startsWith('.') && existsSync(join(modules, name, 'package.json'))) names.add(name)
    }
  }
  return names
}

/** Where a package used by the one in `from` is installed: beside it, or further up. */
function locate(name, from) {
  for (let folder = from; folder.startsWith(root); folder = dirname(folder)) {
    const candidate = join(folder, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
  }
  return null
}

function licenceText(name, folder) {
  const files = readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice)/i.test(file) && statSync(join(folder, file)).isFile())
  // pako is a port of zlib, whose own notice is kept with that part of it.
  if (name === 'pako') files.push('lib/zlib/README')
  const texts = files.filter((file) => existsSync(join(folder, file))).map((file) => readFileSync(join(folder, file), 'utf8').trim())
  if (texts.length) return texts.join('\n\n')
  const supplied = SUPPLIED.find(([pattern]) => pattern.test(name))
  return supplied ? readFileSync(join(root, 'build', 'license-texts', supplied[1]), 'utf8').trim() : null
}

const imported = importedPackages()
await rm(target, { recursive: true, force: true })
await mkdir(target, { recursive: true })

const missing = []
const single = [...imported].filter((name) => name.startsWith('@fontsource/') || name === 'electron').sort()
for (const name of single) {
  const text = licenceText(name, join(modules, name))
  if (text) await writeFile(join(target, `${name.replace('@fontsource/', 'fontsource_')}-LICENSE.txt`), text + '\n')
  else missing.push(name)
}

/** Licence text → the packages under it. */
const byText = new Map()
const seen = new Set()
function add(folder) {
  const info = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  const id = `${info.name} ${info.version}`
  // Type definitions are not part of the compiled app.
  if (seen.has(id) || info.name.startsWith('@types/')) return
  seen.add(id)
  const text = licenceText(info.name, folder)?.replace(/\r\n/g, '\n')
  if (!text) missing.push(info.name)
  else byText.set(text, [...(byText.get(text) ?? []), `${id} (${info.license ?? 'see below'})`])
  for (const [title, file] of INSIDE[info.name] ?? []) {
    byText.set(readFileSync(join(root, 'build', 'license-texts', file), 'utf8').replace(/\r\n/g, '\n').trim(), [title])
  }
  for (const name of Object.keys(info.dependencies ?? {})) {
    const used = locate(name, folder)
    if (used) add(used)
  }
}
for (const name of [...imported].filter((name) => !single.includes(name)).sort()) add(join(modules, name))

const line = '='.repeat(80)
const sections = [...byText].map(([text, names]) => [names.sort(), text]).sort(([a], [b]) => a[0].localeCompare(b[0]))
await writeFile(
  join(target, 'LIBRARIES.txt'),
  `Athar includes the following libraries, each under the licence printed below its name.\n\n${sections.map(([names, text]) => `${line}\n${names.join('\n')}\n${line}\n\n${text}\n`).join('\n')}`
)

if (missing.length) {
  console.error(`No licence text found for: ${missing.join(', ')}\nAdd it to build/license-texts/ (see SUPPLIED in scripts/collect-licenses.mjs).`)
  process.exit(1)
}
console.log(`Licence texts of ${single.length - 1} fonts, Electron and ${seen.size} libraries copied to build/licenses`)
