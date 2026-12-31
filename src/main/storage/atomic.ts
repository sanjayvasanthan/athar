import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'

/**
 * Crash-safe file writes.
 *
 * Data is written to a temporary file, flushed to disk, and then renamed over
 * the destination. The previous version is kept as `<file>.bak`, so a power
 * cut or crash can never leave a document half written: at worst the most
 * recent autosave is lost and the previous one is loaded instead.
 */
export function writeFileAtomic(file: string, data: string | Uint8Array, keepBackup = true): Promise<void> {
  // Two writes of the same file follow each other, so the newest one asked for is the one that stays.
  const write = (writing.get(file) ?? Promise.resolve()).then(() => writeOnce(file, data, keepBackup))
  const settled = write.catch(() => undefined).then(() => {
    if (writing.get(file) === settled) writing.delete(file)
  })
  writing.set(file, settled)
  return write
}

const writing = new Map<string, Promise<void>>()
let writes = 0

async function writeOnce(file: string, data: string | Uint8Array, keepBackup: boolean): Promise<void> {
  await fs.mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.${writes++}.tmp`
  const handle = await fs.open(tmp, 'w')
  try {
    await handle.writeFile(data)
    await handle.sync()
  } catch (error) {
    await handle.close().catch(() => undefined)
    await fs.rm(tmp, { force: true }).catch(() => undefined)
    throw error
  }
  await handle.close()
  if (keepBackup) {
    try {
      await fs.copyFile(file, `${file}.bak`)
    } catch {
      // No previous version yet.
    }
  }
  await renameWithRetry(tmp, file)
}

/** Windows can briefly lock files (antivirus, indexer); retry a few times before giving up. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await fs.rename(from, to)
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)))
    }
  }
  await fs.rm(from, { force: true })
  throw lastError
}

export async function writeJsonAtomic(file: string, value: unknown, keepBackup = true): Promise<void> {
  await writeFileAtomic(file, JSON.stringify(value), keepBackup)
}

/**
 * Read JSON, falling back to the `.bak` copy if the main file is missing or damaged.
 *
 * Damaged copies are kept beside the file as `<file>.damaged`, so saving again never destroys what might still be
 * recovered from them. A file that is there but cannot be read (locked, or a disk fault) is an error rather than an
 * empty result: treating it as empty would let the next save replace it.
 */
export async function readJson<T>(file: string): Promise<{ value: T | null; damaged: boolean }> {
  let damaged = false
  let unreadable: unknown = null
  for (const candidate of [file, `${file}.bak`]) {
    let raw: string
    try {
      raw = await readWithRetry(candidate)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') unreadable ??= error
      continue
    }
    try {
      return { value: JSON.parse(raw) as T, damaged }
    } catch {
      damaged = true
      await fs.copyFile(candidate, `${candidate}.damaged`).catch(() => undefined)
    }
  }
  if (unreadable) throw unreadable
  return { value: null, damaged }
}

export async function readJsonSafe<T>(file: string): Promise<T | null> {
  return (await readJson<T>(file)).value
}

/** Antivirus and sync programs can hold a file for a moment; wait for them before giving up. */
async function readWithRetry(file: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fs.readFile(file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || attempt >= 5) throw error
      await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)))
    }
  }
}

export async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

export async function removeQuiet(...files: string[]): Promise<void> {
  await Promise.all(files.map((file) => fs.rm(file, { force: true })))
}

/** Run async jobs one at a time so concurrent IPC calls cannot interleave writes. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve()

  run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.tail.then(job, job)
    this.tail = next.catch(() => undefined)
    return next
  }
}
