import { SCHEMA_VERSION } from '@shared/defaults'

/**
 * On-disk schema migrations.
 *
 * Every persisted JSON file carries a `schemaVersion`. When the format changes,
 * bump SCHEMA_VERSION in shared/defaults.ts and add a step here that upgrades a
 * file from version N to N + 1. Steps run in order, so a file written by any
 * older release is brought forward one version at a time, and files are only
 * rewritten the next time they are saved.
 */
export type FileKind = 'index' | 'note' | 'pdfState' | 'settings' | 'template'

type Migration = (kind: FileKind, data: Record<string, unknown>) => Record<string, unknown>

/** MIGRATIONS[n] upgrades a file from schema version n to n + 1. */
const MIGRATIONS: Record<number, Migration> = {
  // 1: (kind, data) => { ...; return data }
}

export function migrate<T>(kind: FileKind, data: T): T {
  let current = data as unknown as Record<string, unknown>
  let version = typeof current.schemaVersion === 'number' ? current.schemaVersion : 1
  if (version > SCHEMA_VERSION) {
    throw new Error(
      `This ${kind} file was created by a newer version of Athar (schema ${version}). Please update Athar to open it.`
    )
  }
  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS[version]
    if (step) current = step(kind, current)
    version += 1
    current.schemaVersion = version
  }
  return current as unknown as T
}
