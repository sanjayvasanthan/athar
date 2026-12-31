import { useEffect, useRef } from 'react'
import { reportError } from './ui'

/**
 * Saving open documents. Every open note, book and template has one Autosave: it writes shortly after each change,
 * keeps trying (less and less often) if a write fails, and is what closing a tab or the window waits for.
 */
export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

interface AutosaveOptions {
  /** Unique key of the document, e.g. "note:<id>". */
  key: string
  /** What the document is called, for messages about it. */
  title: () => string
  /** Milliseconds after the last change. */
  delay: () => number
  write: () => Promise<void>
  /** Shown when a write fails (once, not again for every retry). */
  failed: () => string
  onState?: (state: SaveState) => void
}

const RETRY_AFTER = [2000, 5000, 15_000, 30_000, 60_000]
const open = new Map<string, Autosave>()
/** While a backup is being restored nothing may be written: it would land in the restored library. */
let suspended = false

export class Autosave {
  private dirty = false
  private closed = false
  /** Another session has taken over this document, so this one must never write again. */
  private replaced = false
  private failures = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private chain: Promise<void> = Promise.resolve()

  constructor(public options: AutosaveOptions) {}

  open(): void {
    this.closed = false
    const previous = open.get(this.options.key)
    if (previous && previous !== this) previous.replaced = true
    open.set(this.options.key, this)
  }

  /** The document is going away: write what is left, and stay listed until that has worked. */
  close(): void {
    this.closed = true
    void this.flush()
    this.release()
  }

  private release(): void {
    if (this.closed && !this.dirty && open.get(this.options.key) === this) open.delete(this.options.key)
  }

  isDirty(): boolean {
    return this.dirty && !this.replaced
  }

  markDirty(): void {
    this.dirty = true
    this.options.onState?.('dirty')
    this.schedule(this.options.delay())
  }

  /** Forget changes that are not to be written (the document is being replaced by an earlier version). */
  discard(): void {
    clearTimeout(this.timer)
    this.dirty = false
    this.release()
  }

  /** Write now whatever the state, then report whether everything is on disk. */
  async saveNow(): Promise<boolean> {
    this.dirty = true
    await this.flush()
    return !this.dirty
  }

  flush(): Promise<void> {
    clearTimeout(this.timer)
    // Writes follow one another, so two of the same document can never overlap.
    this.chain = this.chain.then(() => this.write())
    return this.chain
  }

  private schedule(after: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), after)
  }

  private async write(): Promise<void> {
    if (!this.dirty || this.replaced || suspended) return
    this.dirty = false
    this.options.onState?.('saving')
    try {
      await this.options.write()
      this.failures = 0
      if (!this.dirty) this.options.onState?.('saved')
      this.release()
    } catch (error) {
      this.dirty = true
      this.options.onState?.('error')
      if (this.failures === 0) reportError(error, this.options.failed())
      this.schedule(RETRY_AFTER[Math.min(this.failures, RETRY_AFTER.length - 1)])
      this.failures++
    }
  }
}

/** The Autosave of a component's document, open for as long as the component is shown. */
export function useAutosave(options: AutosaveOptions, enabled = true): Autosave {
  const ref = useRef<Autosave>()
  ref.current ??= new Autosave(options)
  const autosave = ref.current
  autosave.options = options
  useEffect(() => {
    if (!enabled) return
    autosave.open()
    return () => autosave.close()
  }, [autosave, enabled])
  return autosave
}

export function autosaveFor(key: string): Autosave | undefined {
  return open.get(key)
}

/** Write every pending change in every open document. */
export async function flushAllSessions(): Promise<void> {
  await Promise.all([...open.values()].map((autosave) => autosave.flush()))
}

export async function flushSession(key: string): Promise<void> {
  await open.get(key)?.flush()
}

/** The documents with changes that are not on disk. */
export function unsavedDocuments(): string[] {
  return [...open.values()].filter((autosave) => autosave.isDirty()).map((autosave) => autosave.options.title())
}

export const savingSuspended = (): boolean => suspended

export function suspendSaving(value: boolean): void {
  suspended = value
}
