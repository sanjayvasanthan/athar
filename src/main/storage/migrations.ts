import { ALLAH, SCHEMA_VERSION, defaultFonts, defaultHeaderFooter, defaultPage } from '@shared/defaults'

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

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
type Migration = (kind: FileKind, data: Json) => Json

const OLD_ALLAH = 'الله'

/** Athar 1.0 → 1.1 */
function toVersion2(kind: FileKind, data: Json): Json {
  if (kind === 'note' || kind === 'template') {
    const format = data.format ?? {}
    // Page numbers move from a page setting into the footer.
    if (!data.headerFooter) data.headerFooter = defaultHeaderFooter(format.pageNumbers ?? 'bottom-right')
    if (format.typography) format.typography.honorificFont ??= ''
    format.pageNumbers = 'none'
    data.format = format
    data.comments ??= []
    data.languages ??= ['en', 'ar']
  }
  if (kind === 'settings') {
    const typography = data.defaultFormat?.typography
    // Replace the 1.0 defaults with the 1.1 ones, but only where the user never changed them.
    if (typography && typography.enFont === 'Poppins' && typography.arFont === 'Amiri' && typography.fontSizePt === 11) {
      Object.assign(typography, defaultFonts(process.platform), { arScale: 1, lineHeight: 1.15 })
    }
    if (typography) typography.honorificFont ??= ''
    if (data.defaultFormat) {
      if (!data.defaultHeaderFooter && data.defaultFormat.pageNumbers) data.defaultFormat.pageNumbers = 'none'
    }
    const page = data.defaultPage
    const wasOldDefault = page && page.size === 'A4' && page.orientation === 'portrait' && Object.values(page.margins ?? {}).every((value) => value === 25.4)
    if (wasOldDefault) data.defaultPage = { ...defaultPage(), style: page.style ?? 'blank' }
    // Write "Allah" with its marks in the built-in honorifics that are still unchanged.
    if (Array.isArray(data.honorifics)) {
      const builtIn = new Set(['rahimahullah', 'hafizahullah', 'sallallahu', 'radiyallahu-anhu', 'radiyallahu-anha', 'radiyallahu-anhum'])
      for (const honorific of data.honorifics) {
        if (builtIn.has(honorific.id) && typeof honorific.arabic === 'string') {
          honorific.arabic = honorific.arabic.replace(new RegExp(`(^|\\s)${OLD_ALLAH}(?=\\s|$)`, 'g'), `$1${ALLAH}`)
        }
      }
    }
  }
  return data
}

/** MIGRATIONS[n] upgrades a file from schema version n to n + 1. */
const MIGRATIONS: Record<number, Migration> = {
  1: toVersion2
}

export function migrate<T>(kind: FileKind, data: T): T {
  let current = data as unknown as Json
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
