import type { BackupInfo, Settings } from '@shared/types'
import { createWriteStream, promises as fs } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import yauzl from 'yauzl'
import yazl from 'yazl'
import { t } from './i18n'
import { clearSearchCache } from './search'
import { exists } from './storage/atomic'
import { library } from './storage/library'
import { ensureDataDirs, paths } from './storage/paths'
import { getSettings, invalidateSettingsCache, recordBackup } from './storage/settings'

/**
 * Backups are ordinary zip archives (extension .atharbackup) containing a copy
 * of the whole Library folder: the index, every note, every imported PDF with
 * its annotations, templates and settings.
 */
export const BACKUP_EXTENSION = 'atharbackup'
const MANIFEST = 'athar-backup.json'

async function walk(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else if (entry.isFile() && !entry.name.endsWith('.tmp')) out.push(full)
  }
  return out
}

export function backupFolder(settings: Settings): string {
  return settings.backup.folder || paths.defaultBackupDir()
}

function timestamp(date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

export function defaultBackupName(): string {
  return `Athar backup ${timestamp()}.${BACKUP_EXTENSION}`
}

export async function createBackupAt(destination: string): Promise<string> {
  ensureDataDirs()
  await fs.mkdir(dirname(destination), { recursive: true })
  const root = paths.root()
  const files = await walk(root)
  const zip = new yazl.ZipFile()
  // yazl reports a file it could not read on the archive object, not on the output stream.
  const failed = new Promise<never>((_resolve, reject) => zip.on('error', reject))
  failed.catch(() => undefined)
  for (const file of files) {
    const name = relative(root, file).split(sep).join('/')
    if (name.toLowerCase().endsWith('.pdf')) {
      // Imported books never change, so they can be streamed from disk.
      zip.addFile(file, name)
      continue
    }
    // Everything else may be saved again while the archive is written, so take a copy of it first.
    try {
      zip.addBuffer(await fs.readFile(file), name)
    } catch (error) {
      // Removed or replaced since the folder was listed.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  zip.addBuffer(
    Buffer.from(JSON.stringify({ app: 'Athar', createdAt: Date.now(), files: files.length })),
    MANIFEST
  )
  zip.end()
  const partial = `${destination}.partial`
  const output = zip.outputStream as unknown as Readable
  try {
    await Promise.race([pipeline(output, createWriteStream(partial)), failed])
  } catch (error) {
    output.destroy()
    await fs.rm(partial, { force: true })
    throw error
  }
  await fs.rename(partial, destination)

  await recordBackup()
  return destination
}

export async function listBackups(): Promise<BackupInfo[]> {
  const folder = backupFolder(await getSettings())
  let names: string[] = []
  try {
    names = await fs.readdir(folder)
  } catch {
    return []
  }
  const out: BackupInfo[] = []
  for (const name of names) {
    if (!name.endsWith(`.${BACKUP_EXTENSION}`)) continue
    const file = join(folder, name)
    const stat = await fs.stat(file)
    out.push({ file, name, createdAt: stat.mtimeMs, sizeBytes: stat.size })
  }
  return out.sort((a, b) => b.createdAt - a.createdAt)
}

/** Create the scheduled backup if one is due, then prune old automatic backups. */
export async function runAutoBackupIfDue(): Promise<void> {
  const settings = await getSettings()
  if (settings.backup.auto === 'off') return
  const items = await library.list()
  if (items.length === 0) return
  const interval = settings.backup.auto === 'daily' ? 24 * 3600_000 : 7 * 24 * 3600_000
  if (Date.now() - settings.backup.lastBackupAt < interval) return
  const folder = backupFolder(settings)
  await createBackupAt(join(folder, defaultBackupName().replace('Athar backup', 'Athar auto-backup')))
  const automatic = (await listBackups()).filter((backup) => backup.name.startsWith('Athar auto-backup'))
  for (const old of automatic.slice(Math.max(1, settings.backup.keep))) {
    await fs.rm(old.file, { force: true })
  }
}

function openZip(file: string): Promise<yauzl.ZipFile> {
  return new Promise((resolvePromise, reject) => {
    yauzl.open(file, { lazyEntries: true }, (error, zip) => (error || !zip ? reject(error) : resolvePromise(zip)))
  })
}

async function extractTo(file: string, target: string): Promise<void> {
  const zip = await openZip(file)
  const targetRoot = resolve(target)
  await new Promise<void>((resolvePromise, reject) => {
    zip.on('error', reject)
    zip.on('end', () => resolvePromise())
    zip.on('entry', (entry: yauzl.Entry) => {
      const destination = resolve(targetRoot, entry.fileName)
      // Refuse entries that would be written outside the target folder.
      if (destination !== targetRoot && !destination.startsWith(targetRoot + sep)) {
        reject(new Error(t('The backup contains an invalid file path.')))
        return
      }
      if (entry.fileName.endsWith('/')) {
        fs.mkdir(destination, { recursive: true }).then(() => zip.readEntry(), reject)
        return
      }
      zip.openReadStream(entry, (error, stream) => {
        if (error || !stream) {
          reject(error)
          return
        }
        fs.mkdir(dirname(destination), { recursive: true })
          .then(() => pipeline(stream, createWriteStream(destination)))
          .then(() => zip.readEntry(), reject)
      })
    })
    zip.readEntry()
  }).finally(() => zip.close())
}

/** Windows refuses to move a folder while any file in it is still being read; wait a little for that to finish. */
async function renamePatiently(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fs.rename(from, to)
    } catch (error) {
      if (attempt >= 8) throw error
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 100 * (attempt + 1)))
    }
  }
}

/**
 * Restore a backup. The current library is not deleted: it is moved aside to
 * "Library (before restore …)" next to the data folder so nothing is lost if
 * the wrong backup was chosen.
 */
export async function restoreBackupFrom(file: string): Promise<void> {
  const root = paths.root()
  const staging = `${root}.restoring`
  await fs.rm(staging, { recursive: true, force: true })
  try {
    await extractTo(file, staging)
    if (!(await exists(join(staging, MANIFEST))) || !(await exists(join(staging, 'index.json')))) {
      throw new Error(t('This file is not an Athar backup.'))
    }
    await fs.rm(join(staging, MANIFEST), { force: true })
    // Swapped between two library changes, never in the middle of one.
    await library.replaceWith(async () => {
      const aside = `${root} (before restore ${timestamp()})`
      const had = await exists(root)
      if (had) await renamePatiently(root, aside)
      try {
        await renamePatiently(staging, root)
      } catch (error) {
        // Put the library back rather than leave none.
        if (had) await renamePatiently(aside, root)
        throw error
      }
      invalidateSettingsCache()
      clearSearchCache()
      ensureDataDirs()
    })
  } finally {
    await fs.rm(staging, { recursive: true, force: true })
  }
}
