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
export async function writeFileAtomic(file: string, data: string | Uint8Array, keepBackup = true): Promise<void> {
  await fs.mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  const handle = await fs.open(tmp, 'w')
  try {
    await handle.writeFile(data)
    await handle.sync()
  } finally {
    await handle.close()
  }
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

/** Read JSON, falling back to the `.bak` copy if the main file is missing or corrupt. */
export async function readJsonSafe<T>(file: string): Promise<T | null> {
  for (const candidate of [file, `${file}.bak`]) {
    try {
      const raw = await fs.readFile(candidate, 'utf8')
      if (!raw.trim()) continue
      return JSON.parse(raw) as T
    } catch {
      // Try the next candidate.
    }
  }
  return null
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
