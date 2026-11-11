import { METHODOLOGY_STATEMENT, defaultFormat, defaultHonorifics, defaultPage } from '@shared/defaults'
import type { AppInfo } from '@shared/ipc'
import type { BackupInfo, ComponentKind, Honorific } from '@shared/types'
import { ArrowDown, ArrowUp, FileText, HardDriveDownload, Info, Keyboard, Languages, Palette, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import { Dialog, Segmented, Switch, confirmDialog } from '../../components/ui'
import { updateSettings, useSettings } from '../../state/settings'
import { reportError, toast } from '../../state/ui'
import { flushAllSessions } from '../../state/workspace'
import { ComponentFields, FootnoteFields, HeadingFields, PageFields, TypographyFields } from '../editor/FormatFields'
import { EDITOR_SHORTCUTS, chordFromEvent, effectiveChord, getAppCommands } from '../shortcuts'

export type SettingsSection = 'appearance' | 'defaults' | 'honorifics' | 'shortcuts' | 'backup' | 'about'

const SECTIONS: { id: SettingsSection; label: string; icon: ReactNode }[] = [
  { id: 'appearance', label: 'General', icon: <Palette size={15} /> },
  { id: 'defaults', label: 'New note defaults', icon: <FileText size={15} /> },
  { id: 'honorifics', label: 'Honorifics', icon: <Languages size={15} /> },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: <Keyboard size={15} /> },
  { id: 'backup', label: 'Backup & data', icon: <HardDriveDownload size={15} /> },
  { id: 'about', label: 'About Athar', icon: <Info size={15} /> }
]

export function SettingsDialog({ initial = 'appearance', onClose, onShowWelcome }: { initial?: SettingsSection; onClose: () => void; onShowWelcome: () => void }): ReactNode {
  const [section, setSection] = useState<SettingsSection>(initial)
  return (
    <Dialog title="Settings" size="xwide" onClose={onClose}>
      <div className="settings">
        <nav className="settings-nav">
          {SECTIONS.map((entry) => (
            <button key={entry.id} className={section === entry.id ? 'on' : ''} onClick={() => setSection(entry.id)}>
              {entry.icon}
              {entry.label}
            </button>
          ))}
        </nav>
        <div className="settings-page">
          {section === 'appearance' && <Appearance />}
          {section === 'defaults' && <Defaults />}
          {section === 'honorifics' && <Honorifics />}
          {section === 'shortcuts' && <Shortcuts />}
          {section === 'backup' && <Backup />}
          {section === 'about' && (
            <About
              onShowWelcome={() => {
                onClose()
                onShowWelcome()
              }}
            />
          )}
        </div>
      </div>
    </Dialog>
  )
}

// ───────────────────────── General ─────────────────────────

function Appearance(): ReactNode {
  const settings = useSettings((state) => state.settings)
  return (
    <>
      <h3>General</h3>
      <div className="field-row">
        <label>Interface theme</label>
        <Segmented
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'black', label: 'Black' },
            { value: 'white', label: 'White' }
          ]}
        />
      </div>
      <p className="hint" style={{ marginLeft: 160, marginTop: -4 }}>
        The theme changes the interface only. Note pages are always white, and Athar’s light-blue accent is the same in both themes.
      </p>
      <div className="field-row">
        <label>Check spelling</label>
        <Switch on={settings.spellcheck} onChange={(spellcheck) => updateSettings({ spellcheck })} />
        <span className="hint">Underlines misspelt English words in notes (applies to notes opened from now on).</span>
      </div>
      <div className="field-row">
        <label>Save changes after</label>
        <select className="field" style={{ flex: 'none', width: 170 }} value={settings.autosaveDelayMs} onChange={(event) => updateSettings({ autosaveDelayMs: Number(event.target.value) })}>
          <option value={400}>0.4 seconds</option>
          <option value={800}>0.8 seconds</option>
          <option value={1500}>1.5 seconds</option>
          <option value={3000}>3 seconds</option>
        </select>
        <span className="hint">Notes save automatically once you pause typing.</span>
      </div>
    </>
  )
}

// ───────────────────────── Defaults for new notes ─────────────────────────

type DefaultsTab = 'page' | 'text' | 'headings' | ComponentKind | 'footnotes'
const DEFAULT_TABS: { id: DefaultsTab; label: string }[] = [
  { id: 'page', label: 'Page' },
  { id: 'text', label: 'Text & fonts' },
  { id: 'headings', label: 'Headings' },
  { id: 'quran', label: 'Qur’an' },
  { id: 'hadith', label: 'Ḥadīth' },
  { id: 'scholar', label: 'Scholar quotes' },
  { id: 'footnotes', label: 'Footnotes & numbering' }
]

function Defaults(): ReactNode {
  const settings = useSettings((state) => state.settings)
  const [tab, setTab] = useState<DefaultsTab>('page')
  const page = settings.defaultPage
  const format = settings.defaultFormat
  return (
    <>
      <h3>Defaults for new notes</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        Used when a note is created. Existing notes keep their own setup, which you can change from the note’s Document setup button.
      </p>
      <div className="tab-strip">
        {DEFAULT_TABS.map((entry) => (
          <button key={entry.id} className={tab === entry.id ? 'on' : ''} onClick={() => setTab(entry.id)}>
            {entry.label}
          </button>
        ))}
      </div>
      {tab === 'page' && <PageFields page={page} onChange={(defaultPage) => updateSettings({ defaultPage })} />}
      {tab === 'text' && <TypographyFields format={format} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {tab === 'headings' && <HeadingFields format={format} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {(tab === 'quran' || tab === 'hadith' || tab === 'scholar') && <ComponentFields format={format} kind={tab} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {tab === 'footnotes' && <FootnoteFields format={format} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      <div style={{ marginTop: 16 }}>
        <button
          className="btn small"
          onClick={async () => {
            if (await confirmDialog({ title: 'Reset defaults?', message: 'Page setup and formatting for new notes will return to Athar’s original values.', confirmLabel: 'Reset' })) {
              updateSettings({ defaultPage: defaultPage(), defaultFormat: defaultFormat() })
            }
          }}
        >
          Reset to Athar’s defaults
        </button>
      </div>
    </>
  )
}

// ───────────────────────── Honorifics ─────────────────────────

function ChordButton({ value, onChange }: { value: string; onChange: (chord: string) => void }): ReactNode {
  const [recording, setRecording] = useState(false)
  useEffect(() => {
    if (!recording) return
    const onKey = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setRecording(false)
        return
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        onChange('')
        setRecording(false)
        return
      }
      const chord = chordFromEvent(event)
      if (!chord) return
      if (!/^(Ctrl|Alt)\+/.test(chord) && !/^F\d+$/.test(chord)) {
        toast('Shortcuts need Ctrl or Alt (or a function key).')
        return
      }
      onChange(chord)
      setRecording(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording, onChange])
  return (
    <button className={`chord-btn ${recording ? 'recording' : ''}`} onClick={() => setRecording(!recording)} title="Click, then press the keys. Backspace clears; Esc cancels.">
      {recording ? 'Press keys…' : value || 'None'}
    </button>
  )
}

function Honorifics(): ReactNode {
  const honorifics = useSettings((state) => state.settings.honorifics)
  const update = (next: Honorific[]): void => updateSettings({ honorifics: next })
  const patch = (id: string, change: Partial<Honorific>): void => update(honorifics.map((entry) => (entry.id === id ? { ...entry, ...change } : entry)))
  const move = (index: number, by: number): void => {
    const next = honorifics.slice()
    const [entry] = next.splice(index, 1)
    next.splice(index + by, 0, entry)
    update(next)
  }
  return (
    <>
      <h3>Honorifics</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        Honorifics can be inserted at the cursor from the note toolbar, from the ﷺ button in the title bar (which also works in search boxes, names and PDF text notes), or with a shortcut. “Quick” entries get their own toolbar button.
      </p>
      <div className="honorific-row head">
        <span>Arabic</span>
        <span>Transliteration / description</span>
        <span>Quick</span>
        <span>Shortcut</span>
        <span />
      </div>
      {honorifics.map((entry, index) => (
        <div key={entry.id} className="honorific-row">
          <input className="field arabic" dir="rtl" lang="ar" style={{ fontSize: 16 }} value={entry.arabic} onChange={(event) => patch(entry.id, { arabic: event.target.value })} />
          <input className="field" value={entry.transliteration} onChange={(event) => patch(entry.id, { transliteration: event.target.value })} />
          <Switch on={entry.quick} onChange={(quick) => patch(entry.id, { quick })} label="Show as quick button" />
          <ChordButton
            value={entry.shortcut}
            onChange={(shortcut) => {
              const clash = shortcut && honorifics.find((other) => other.id !== entry.id && other.shortcut === shortcut)
              if (clash) toast(`That shortcut was used by ${clash.arabic}; it has been moved here.`)
              update(honorifics.map((other) => (other.id === entry.id ? { ...other, shortcut } : other.shortcut === shortcut && shortcut ? { ...other, shortcut: '' } : other)))
            }}
          />
          <span className="row" style={{ gap: 0 }}>
            <button className="icon-btn" title="Move up" disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUp size={14} />
            </button>
            <button className="icon-btn" title="Move down" disabled={index === honorifics.length - 1} onClick={() => move(index, 1)}>
              <ArrowDown size={14} />
            </button>
            <button className="icon-btn" title="Remove" onClick={() => update(honorifics.filter((other) => other.id !== entry.id))}>
              <Trash2 size={14} />
            </button>
          </span>
        </div>
      ))}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn small" onClick={() => update([...honorifics, { id: crypto.randomUUID(), arabic: '', transliteration: '', quick: false, shortcut: '' }])}>
          <Plus size={14} /> Add honorific
        </button>
        <button
          className="btn small ghost"
          onClick={async () => {
            if (await confirmDialog({ title: 'Restore the default honorifics?', message: 'Your custom honorifics and shortcuts will be replaced by the original list.', confirmLabel: 'Restore' })) update(defaultHonorifics())
          }}
        >
          Restore defaults
        </button>
      </div>
    </>
  )
}

// ───────────────────────── Shortcuts ─────────────────────────

function Shortcuts(): ReactNode {
  const overrides = useSettings((state) => state.settings.shortcuts)
  const honorifics = useSettings((state) => state.settings.honorifics)
  const commands = getAppCommands()
  const setChord = (id: string, chord: string): void => {
    const taken = commands.find((command) => command.id !== id && effectiveChord(command) === chord && chord) ?? null
    const honorific = chord ? honorifics.find((entry) => entry.shortcut === chord) : undefined
    if (taken || honorific) {
      toast(`“${chord}” is already used by ${taken ? taken.title : honorific!.arabic}.`, 'error')
      return
    }
    updateSettings({ shortcuts: { ...overrides, [id]: chord } })
  }
  return (
    <>
      <h3>Keyboard shortcuts</h3>
      <h4>Application</h4>
      {commands.map((command) => (
        <div key={command.id} className="shortcut-row">
          <span className="grow">{command.title}</span>
          {overrides[command.id] !== undefined && overrides[command.id] !== command.defaultChord && (
            <button
              className="btn small ghost"
              onClick={() => {
                const next = { ...overrides }
                delete next[command.id]
                updateSettings({ shortcuts: next })
              }}
            >
              Reset
            </button>
          )}
          <ChordButton value={overrides[command.id] ?? command.defaultChord} onChange={(chord) => setChord(command.id, chord)} />
        </div>
      ))}
      <h4>Honorifics</h4>
      <p className="hint">Honorific shortcuts are set in the Honorifics section.</p>
      {honorifics
        .filter((entry) => entry.shortcut)
        .map((entry) => (
          <div key={entry.id} className="shortcut-row">
            <span className="grow">
              <span className="arabic" style={{ fontSize: 15 }}>
                {entry.arabic}
              </span>{' '}
              <span className="hint">{entry.transliteration}</span>
            </span>
            <span className="kbd">{entry.shortcut}</span>
          </div>
        ))}
      <h4>Editing (fixed)</h4>
      {EDITOR_SHORTCUTS.map((entry) => (
        <div key={entry.title} className="shortcut-row">
          <span className="grow">{entry.title}</span>
          <span className="kbd">{entry.chord}</span>
        </div>
      ))}
    </>
  )
}

// ───────────────────────── Backup ─────────────────────────

const formatSize = (bytes: number): string => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`)

function Backup(): ReactNode {
  const settings = useSettings((state) => state.settings)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [backups, setBackups] = useState<BackupInfo[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = (): void => {
    void window.athar.api.getAppInfo().then(setInfo)
    void window.athar.api.listBackups().then(setBackups)
  }
  useEffect(refresh, [settings.backup.folder])

  const create = async (chooseLocation: boolean): Promise<void> => {
    setBusy(true)
    try {
      await flushAllSessions()
      const result = await window.athar.api.createBackup(chooseLocation)
      if (result.ok && result.path) {
        const path = result.path
        toast(chooseLocation ? `Data exported to ${path}` : 'Backup created', 'success', { label: 'Show in folder', run: () => void window.athar.api.showItemInFolder(path) })
      } else if (result.error) toast(`Backup failed: ${result.error}`, 'error')
      refresh()
    } catch (error) {
      reportError(error, 'Backup failed')
    } finally {
      setBusy(false)
    }
  }

  const restore = async (file: string | null): Promise<void> => {
    const confirmed = await confirmDialog({
      title: 'Restore from a backup?',
      message: 'Your library will be replaced by the contents of the backup. The current library is not deleted — it is moved aside next to the data folder, so it can be recovered if you change your mind.',
      confirmLabel: file ? 'Restore this backup' : 'Choose backup…'
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await flushAllSessions()
      const result = await window.athar.api.restoreBackup(file)
      if (result.error) toast(`Restore failed: ${result.error}`, 'error')
    } catch (error) {
      reportError(error, 'Restore failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h3>Backup &amp; data</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        Everything is stored on this computer. A backup is a single file containing all folders, notes, handwriting, imported PDFs with their annotations, templates and settings.
      </p>
      <div className="row" style={{ flexWrap: 'wrap', margin: '10px 0 4px' }}>
        <button className="btn primary" disabled={busy} onClick={() => void create(false)}>
          Create backup now
        </button>
        <button className="btn" disabled={busy} onClick={() => void create(true)}>
          Export all data…
        </button>
        <button className="btn" disabled={busy} onClick={() => void restore(null)}>
          Restore from file…
        </button>
        {busy && <div className="spinner" />}
      </div>

      <h4>Automatic backups</h4>
      <div className="field-row">
        <label>Back up automatically</label>
        <Segmented
          value={settings.backup.auto}
          onChange={(auto) => updateSettings({ backup: { ...settings.backup, auto } })}
          options={[
            { value: 'off', label: 'Off' },
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' }
          ]}
        />
      </div>
      <div className="field-row">
        <label>Keep the last</label>
        <select className="field" style={{ flex: 'none', width: 90 }} value={settings.backup.keep} onChange={(event) => updateSettings({ backup: { ...settings.backup, keep: Number(event.target.value) } })}>
          {[3, 5, 10, 20].map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
        <span className="hint">automatic backups (manual backups are never removed)</span>
      </div>
      <div className="field-row">
        <label>Backup folder</label>
        <span className="grow truncate hint" title={info?.backupDir}>
          {info?.backupDir ?? '…'}
        </span>
        <button
          className="btn small"
          onClick={async () => {
            const folder = await window.athar.api.chooseBackupFolder()
            if (folder) updateSettings({ backup: { ...settings.backup, folder } })
          }}
        >
          Change…
        </button>
        {settings.backup.folder && (
          <button className="btn small ghost" onClick={() => updateSettings({ backup: { ...settings.backup, folder: '' } })}>
            Use default
          </button>
        )}
      </div>

      <h4>Backups in this folder</h4>
      {backups.length === 0 && <p className="hint">No backups yet.</p>}
      {backups.slice(0, 12).map((backup) => (
        <div key={backup.file} className="shortcut-row">
          <span className="grow truncate">{backup.name}</span>
          <span className="hint">
            {new Date(backup.createdAt).toLocaleString()} · {formatSize(backup.sizeBytes)}
          </span>
          <button className="btn small" disabled={busy} onClick={() => void restore(backup.file)}>
            Restore
          </button>
        </div>
      ))}

      <h4>Data folder</h4>
      <div className="field-row">
        <span className="grow truncate hint" title={info?.dataDir}>
          {info?.dataDir ?? '…'}
        </span>
        <button className="btn small" onClick={() => void window.athar.api.openDataFolder()}>
          Open folder
        </button>
      </div>
      <p className="hint">Uninstalling or updating Athar does not remove this folder.</p>
    </>
  )
}

// ───────────────────────── About ─────────────────────────

function About({ onShowWelcome }: { onShowWelcome: () => void }): ReactNode {
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void window.athar.api.getAppInfo().then(setInfo)
  }, [])
  return (
    <div className="about">
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Logo size={76} />
      </div>
      <h2 style={{ margin: '12px 0 0', fontSize: 24, fontWeight: 600 }}>Athar</h2>
      <div className="hint">Version {info?.version ?? '…'}</div>
      <p style={{ color: 'var(--text-dim)', maxWidth: 480, margin: '14px auto 0', lineHeight: 1.7 }}>
        Athar is a digital study environment for students of Islamic knowledge: a place to organise study materials, read and annotate books, write notes in Arabic and English, and keep references together.
      </p>
      <div className="methodology">{METHODOLOGY_STATEMENT}</div>
      <p className="hint">All documents are stored locally on this computer. Athar works fully offline.</p>
      <button className="btn" onClick={onShowWelcome}>
        Show the welcome introduction again
      </button>
    </div>
  )
}
