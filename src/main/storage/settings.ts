import { defaultSettings, normaliseAppearance, upgradeComponentDefaults, upgradeHonorificDefaults, withDefaults } from '@shared/defaults'
import { builtinTemplates } from '@shared/templates'
import type { Settings, Template, WorkspaceState } from '@shared/types'
import { promises as fs } from 'node:fs'
import { t } from '../i18n'
import { readJsonSafe, removeQuiet, writeJsonAtomic } from './atomic'
import { migrate } from './migrations'
import { assertId, paths } from './paths'

let cached: Settings | null = null

export async function getSettings(): Promise<Settings> {
  if (cached) return cached
  const stored = await readJsonSafe<Settings>(paths.settings())
  // The honorific upgrade looks at the stored file before missing fields are filled in with today's defaults.
  cached = normaliseAppearance(withDefaults(stored ? upgradeComponentDefaults(upgradeHonorificDefaults(migrate('settings', stored))) : null, defaultSettings()))
  return cached
}

export async function saveSettings(settings: Settings): Promise<void> {
  const next = normaliseAppearance(withDefaults(settings, defaultSettings()))
  // The window keeps its own copy of the settings and does not know when a backup was made: only this side does.
  const known = (await getSettings()).backup.lastBackupAt
  if (known > next.backup.lastBackupAt) next.backup = { ...next.backup, lastBackupAt: known }
  cached = next
  await writeJsonAtomic(paths.settings(), next)
}

/** Note when a backup was made, without disturbing any other setting. */
export async function recordBackup(at = Date.now()): Promise<void> {
  const settings = await getSettings()
  await saveSettings({ ...settings, backup: { ...settings.backup, lastBackupAt: at } })
}

export function invalidateSettingsCache(): void {
  cached = null
}

const EMPTY_WORKSPACE: WorkspaceState = { layout: null, expandedFolders: [] }

export async function getWorkspace(): Promise<WorkspaceState> {
  const stored = await readJsonSafe<WorkspaceState>(paths.workspace())
  return { ...EMPTY_WORKSPACE, ...(stored ?? {}) }
}

export async function saveWorkspace(state: WorkspaceState): Promise<void> {
  await writeJsonAtomic(paths.workspace(), state, false)
}

// ───────────────────────── Templates ─────────────────────────

export async function listTemplates(): Promise<Template[]> {
  const settings = await getSettings()
  const builtin = builtinTemplates(settings.defaultPage, settings.defaultFormat)
  const custom: Template[] = []
  let files: string[] = []
  try {
    files = await fs.readdir(paths.templatesDir())
  } catch {
    // Folder not created yet.
  }
  for (const file of files) {
    if (!file.endsWith('.json')) continue
    const template = await readJsonSafe<Template>(paths.template(file.slice(0, -5)))
    if (template?.id) custom.push({ ...migrate('template', template), builtin: false })
  }
  custom.sort((a, b) => a.name.localeCompare(b.name))
  return [...builtin, ...custom]
}

export async function getTemplate(id: string): Promise<Template | null> {
  return (await listTemplates()).find((template) => template.id === id) ?? null
}

export async function saveTemplate(template: Template): Promise<void> {
  if (template.id.startsWith('builtin-')) throw new Error(t('Built-in templates cannot be changed. Duplicate it first.'))
  assertId(template.id)
  await writeJsonAtomic(paths.template(template.id), { ...template, builtin: false, updatedAt: Date.now() })
}

export async function deleteTemplate(id: string): Promise<void> {
  if (id.startsWith('builtin-')) throw new Error(t('Built-in templates cannot be deleted.'))
  assertId(id)
  await removeQuiet(paths.template(id), `${paths.template(id)}.bak`)
}
