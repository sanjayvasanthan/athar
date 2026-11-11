/**
 * Generates the Windows icon set from build/logo.svg.
 *
 *   build/icon.png   512 px master (used by electron-builder)
 *   build/icon.ico   multi-size icon for the executable, installer and shortcuts
 *   src/renderer/src/assets/logo.png  256 px copy for in-app use
 *
 * Run with:  npm run icons
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = await readFile(join(root, 'build/logo.svg'))

const render = (size) => sharp(svg, { density: Math.ceil((72 * size) / 512) * 4 }).resize(size, size).png().toBuffer()

/** An .ico file is a small directory followed by the images; PNG payloads are valid for every size. */
function buildIco(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  const entries = []
  let offset = 6 + images.length * 16
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(size >= 256 ? 0 : size, 0)
    entry.writeUInt8(size >= 256 ? 0 : size, 1)
    entry.writeUInt8(0, 2)
    entry.writeUInt8(0, 3)
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += data.length
    entries.push(entry)
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)])
}

const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = []
for (const size of sizes) images.push({ size, data: await render(size) })

await mkdir(join(root, 'src/renderer/src/assets'), { recursive: true })
await writeFile(join(root, 'build/icon.ico'), buildIco(images))
await writeFile(join(root, 'build/icon.png'), await render(512))
await writeFile(join(root, 'src/renderer/src/assets/logo.png'), await render(256))
console.log('Icons written: build/icon.ico, build/icon.png, src/renderer/src/assets/logo.png')
