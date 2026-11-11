/**
 * Copies the licence texts of the bundled fonts and of the main libraries into
 * build/licenses/, so they ship inside the installed application (the fonts
 * are under the SIL Open Font License, which requires this).
 *
 * Run automatically by `npm run dist`.
 */
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const modules = join(root, 'node_modules')
const target = join(root, 'build', 'licenses')

const libraries = ['electron', 'react', 'react-dom', '@tiptap/core', 'prosemirror-model', 'pdfjs-dist', 'pdf-lib', 'perfect-freehand', 'dockview-core', 'docx', 'lucide-react', 'zustand', 'yazl', 'yauzl']
const fonts = (await readdir(join(modules, '@fontsource'))).map((name) => `@fontsource/${name}`)

await rm(target, { recursive: true, force: true })
await mkdir(target, { recursive: true })

let copied = 0
for (const name of [...fonts, ...libraries]) {
  const folder = join(modules, name)
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'license.md'].map((candidate) => join(folder, candidate)).find(existsSync)
  if (!file) {
    console.warn(`No licence file found for ${name}`)
    continue
  }
  await copyFile(file, join(target, `${name.replace(/[@/]/g, '_').replace(/^_/, '')}-LICENSE.txt`))
  copied++
}
console.log(`Copied ${copied} licence files to build/licenses`)
