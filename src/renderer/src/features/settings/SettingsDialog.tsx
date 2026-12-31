import { METHODOLOGY_STATEMENT, defaultFormat, defaultHonorifics } from '@shared/defaults'
import type { AppInfo } from '@shared/ipc'
import { docLanguage } from '@shared/languages'
import type { BackupInfo, ComponentKind, DrawCursor, Honorific } from '@shared/types'
import { ArrowDown, ArrowUp, FileText, HardDriveDownload, Info, Keyboard, Languages, Palette, PenLine, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { ACCENTS, AccentLabel, CustomAccentPopover } from '../../components/Accent'
import { Logo } from '../../components/Logo'
import { Dialog, Segmented, Switch, confirmDialog } from '../../components/ui'
import { UI_LANGUAGES, formatDate, keyLabel, useT } from '../../i18n'
import { updateSettings, useSettings } from '../../state/settings'
import { openDialog, reportError, toast } from '../../state/ui'
import { flushAllSessions, suspendSaving } from '../../state/autosave'
import { mayLoseUnsaved, saveEverything } from '../../state/closing'
import { ComponentFields, FootnoteFields, HeadingFields, TypographyFields } from '../editor/FormatFields'
import { LanguageDialog } from '../editor/docDialogs'
import { cursorPreview } from '../ink/cursor'
import { EDITOR_SHORTCUTS, chordFromEvent, effectiveChord, getAppCommands } from '../shortcuts'

export type SettingsSection = 'appearance' | 'defaults' | 'drawing' | 'honorifics' | 'shortcuts' | 'backup' | 'about'

export function SettingsDialog({ initial = 'appearance', onClose, onShowWelcome }: { initial?: SettingsSection; onClose: () => void; onShowWelcome: () => void }): ReactNode {
  const t = useT()
  const [section, setSection] = useState<SettingsSection>(initial)
  const sections: { id: SettingsSection; label: string; icon: ReactNode }[] = [
    { id: 'appearance', label: t('General'), icon: <Palette size={15} /> },
    { id: 'defaults', label: t('New note defaults'), icon: <FileText size={15} /> },
    { id: 'drawing', label: t('Drawing'), icon: <PenLine size={15} /> },
    { id: 'honorifics', label: t('Honorifics'), icon: <Languages size={15} /> },
    { id: 'shortcuts', label: t('Keyboard shortcuts'), icon: <Keyboard size={15} /> },
    { id: 'backup', label: t('Backup & data'), icon: <HardDriveDownload size={15} /> },
    { id: 'about', label: t('About Athar'), icon: <Info size={15} /> }
  ]
  return (
    <Dialog title={t('Settings')} size="xwide" onClose={onClose}>
      <div className="settings">
        <nav className="settings-nav">
          {sections.map((entry) => (
            <button key={entry.id} className={section === entry.id ? 'on' : ''} onClick={() => setSection(entry.id)}>
              {entry.icon}
              {entry.label}
            </button>
          ))}
        </nav>
        <div className="settings-page" key={section}>
          {section === 'appearance' && <Appearance />}
          {section === 'defaults' && <Defaults />}
          {section === 'drawing' && <Drawing />}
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
  const t = useT()
  const settings = useSettings((state) => state.settings)
  const [wheelAt, setWheelAt] = useState<DOMRect | null>(null)
  return (
    <>
      <h3>{t('General')}</h3>
      <div className="field-row">
        <label>{t('Interface theme')}</label>
        <Segmented
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'white', label: t('Light') },
            { value: 'black', label: t('Dark') }
          ]}
        />
      </div>
      <div className="field-row">
        <label>{t('Interface colour')}</label>
        <div className="accent-picker" role="radiogroup" aria-label={t('Interface colour')}>
          {ACCENTS.map((accent) => (
            <button key={accent} role="radio" aria-checked={settings.accent === accent} className={`accent-chip ${settings.accent === accent ? 'on' : ''}`}
              onClick={(event) => {
                updateSettings({ accent })
                // The custom colour opens its colour wheel.
                if (accent === 'custom') setWheelAt(event.currentTarget.getBoundingClientRect())
              }}
            >
              <AccentLabel accent={accent} />
            </button>
          ))}
        </div>
        {wheelAt && <CustomAccentPopover anchor={wheelAt} onClose={() => setWheelAt(null)} />}
      </div>
      <div className="field-row">
        <label>{t('Interface look')}</label>
        <Segmented
          value={settings.look}
          onChange={(look) => updateSettings({ look })}
          options={[
            { value: 'classic', label: t('Classic') },
            { value: 'ripple', label: t('Ripple') },
            { value: 'galaxy', label: t('Galaxy') }
          ]}
        />
      </div>
      <p className="hint settings-note">{t('Classic has clean, defined edges. Ripple blends everything softly, glows around what you choose, and ripples gently where you click. Galaxy sets everything among slowly drifting stars, and a faint ripple of stars spreads where you click.')}</p>
      <p className="hint settings-note">{t('The theme, colour and look change the interface only, the logo included. Your notes keep their own colours, and each note’s page colour is set from its toolbar.')}</p>
      <div className="field-row">
        <label>{t('Interface language')}</label>
        <select className="field" style={{ flex: 'none', width: 240 }} value={settings.uiLanguage} onChange={(event) => updateSettings({ uiLanguage: event.target.value })}>
          <option value="auto">{t('Same as this computer')}</option>
          {UI_LANGUAGES.map((language) => (
            <option key={language.code} value={language.code}>
              {language.native}
              {language.native !== language.name ? ` — ${language.name}` : ''}
            </option>
          ))}
        </select>
      </div>
      <p className="hint settings-note">{t('Translations other than English are drafts and may contain mistakes. Your notes are never translated.')}</p>
      <div className="field-row">
        <label>{t('Check spelling')}</label>
        <Switch on={settings.spellcheck} onChange={(spellcheck) => updateSettings({ spellcheck })} />
        <span className="hint">{t('Underlines misspelt words in notes, using this computer’s dictionaries.')}</span>
      </div>
      <div className="field-row">
        <label>{t('Save changes after')}</label>
        <select className="field" style={{ flex: 'none', width: 170 }} value={settings.autosaveDelayMs} onChange={(event) => updateSettings({ autosaveDelayMs: Number(event.target.value) })}>
          {[400, 800, 1500, 3000].map((ms) => (
            <option key={ms} value={ms}>
              {t('{seconds} seconds', { seconds: ms / 1000 })}
            </option>
          ))}
        </select>
        <span className="hint">{t('Notes save automatically once you pause typing.')}</span>
      </div>
    </>
  )
}

// ───────────────────────── Defaults for new notes ─────────────────────────

type DefaultsTab = 'text' | 'headings' | ComponentKind | 'footnotes' | 'language'

function Defaults(): ReactNode {
  const t = useT()
  const settings = useSettings((state) => state.settings)
  const [tab, setTab] = useState<DefaultsTab>('text')
  const format = settings.defaultFormat
  const tabs: { id: DefaultsTab; label: string }[] = [
    { id: 'text', label: t('Text & fonts') },
    { id: 'headings', label: t('Headings') },
    { id: 'quran', label: t('Qur’an') },
    { id: 'hadith', label: t('Ḥadīth') },
    { id: 'scholar', label: t('Scholar quotes') },
    { id: 'footnotes', label: t('Footnotes') },
    { id: 'language', label: t('Language') }
  ]
  return (
    <>
      <h3>{t('Defaults for new notes')}</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        {t('Used when a note is created. Page size and margins are set from File → Page setup in any note (“Set as default”).')}
      </p>
      <div className="tab-strip">
        {tabs.map((entry) => (
          <button key={entry.id} className={tab === entry.id ? 'on' : ''} onClick={() => setTab(entry.id)}>
            {entry.label}
          </button>
        ))}
      </div>
      {tab === 'text' && <TypographyFields format={format} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {tab === 'headings' && <HeadingFields format={format} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {(tab === 'quran' || tab === 'hadith' || tab === 'scholar') && <ComponentFields format={format} kind={tab} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {tab === 'footnotes' && <FootnoteFields format={format} onChange={(defaultFormat) => updateSettings({ defaultFormat })} />}
      {tab === 'language' && (
        <div className="field-row">
          <label>{t('Document languages')}</label>
          <span className="grow">{settings.defaultLanguages.map((code) => docLanguage(code)?.name ?? code).join(', ')}</span>
          <button className="btn small" onClick={() => openDialog((close) => <LanguageDialog languages={settings.defaultLanguages} onClose={close} onChange={(defaultLanguages) => updateSettings({ defaultLanguages })} />)}>
            {t('Change…')}
          </button>
        </div>
      )}
      <div style={{ marginTop: 16 }}>
        <button
          className="btn small"
          onClick={async () => {
            if (await confirmDialog({ title: t('Reset defaults?'), message: t('Formatting for new notes will return to Athar’s original values.'), confirmLabel: t('Reset') })) {
              updateSettings({ defaultFormat: defaultFormat() })
            }
          }}
        >
          {t('Reset to Athar’s defaults')}
        </button>
      </div>
    </>
  )
}

// ───────────────────────── Drawing ─────────────────────────

function Drawing(): ReactNode {
  const t = useT()
  const drawing = useSettings((state) => state.settings.drawing)
  const set = (patch: Partial<typeof drawing>): void => updateSettings((current) => ({ ...current, drawing: { ...current.drawing, ...patch } }))
  const styles: { value: DrawCursor; label: string; hint: string }[] = [
    { value: 'dot', label: t('Dot'), hint: t('A small dot in the pen colour, showing exactly where ink will land.') },
    { value: 'outline', label: t('Brush outline'), hint: t('A circle as wide as the stroke you are about to draw.') },
    { value: 'crosshair', label: t('Crosshair'), hint: t('A thin cross, for precise lines and shapes.') },
    { value: 'pen', label: t('Pen'), hint: t('A small pen pointer.') }
  ]
  return (
    <>
      <h3>{t('Drawing')}</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        {t('How the pointer looks while you write or draw on notes and PDFs.')}
      </p>
      <div className="cursor-styles">
        {styles.map((style) => (
          <button key={style.value} className={`cursor-style ${drawing.cursor === style.value ? 'on' : ''}`} onClick={() => set({ cursor: style.value })}>
            <span className="cursor-preview" style={{ cursor: cursorPreview(style.value, drawing.cursorSize, '#1a1a1a', 2.5) }}>
              <img alt="" src={cursorPreview(style.value, drawing.cursorSize, '#1a1a1a', 2.5, true)} />
            </span>
            <strong>{style.label}</strong>
            <span className="hint">{style.hint}</span>
          </button>
        ))}
      </div>
      <div className="field-row" style={{ marginTop: 16 }}>
        <label>{t('Cursor size')}</label>
        <input type="range" min={2} max={20} step={1} value={drawing.cursorSize} onChange={(event) => set({ cursorSize: Number(event.target.value) })} disabled={drawing.cursor === 'outline' || drawing.cursor === 'crosshair'} />
        <span className="hint">{drawing.cursor === 'outline' ? t('Follows the stroke width') : `${drawing.cursorSize} px`}</span>
      </div>
      <p className="hint">{t('The eraser always shows a circle at its real size, and the selection tool keeps a normal arrow.')}</p>
    </>
  )
}

// ───────────────────────── Honorifics ─────────────────────────

function ChordButton({ value, onChange }: { value: string; onChange: (chord: string) => void }): ReactNode {
  const t = useT()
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
        toast(t('Shortcuts need Ctrl or Alt (or a function key).'))
        return
      }
      onChange(chord)
      setRecording(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording, onChange, t])
  return (
    <button className={`chord-btn ${recording ? 'recording' : ''}`} onClick={() => setRecording(!recording)} title={t('Click, then press the keys. Backspace clears; Esc cancels.')}>
      {recording ? t('Press keys…') : value ? keyLabel(value) : t('None')}
    </button>
  )
}

function Honorifics(): ReactNode {
  const t = useT()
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
      <h3>{t('Honorifics')}</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        {t('Honorifics are inserted at the cursor from the note toolbar or with a shortcut. Shortcuts also work in search boxes, names and PDF text notes. “Quick” entries get their own toolbar button.')}
      </p>
      <div className="honorific-row head">
        <span>{t('Arabic')}</span>
        <span>{t('Transliteration / description')}</span>
        <span>{t('Quick')}</span>
        <span>{t('Shortcut')}</span>
        <span />
      </div>
      {honorifics.map((entry, index) => (
        <div key={entry.id} className="honorific-row">
          <input className="field arabic" dir="rtl" lang="ar" style={{ fontSize: 16 }} value={entry.arabic} onChange={(event) => patch(entry.id, { arabic: event.target.value })} />
          <input className="field" value={entry.transliteration} onChange={(event) => patch(entry.id, { transliteration: event.target.value })} />
          <Switch on={entry.quick} onChange={(quick) => patch(entry.id, { quick })} label={t('Show as quick button')} />
          <ChordButton
            value={entry.shortcut}
            onChange={(shortcut) => {
              const clash = shortcut && honorifics.find((other) => other.id !== entry.id && other.shortcut === shortcut)
              if (clash) toast(t('That shortcut was used by {name}; it has been moved here.', { name: clash.arabic }))
              update(honorifics.map((other) => (other.id === entry.id ? { ...other, shortcut } : other.shortcut === shortcut && shortcut ? { ...other, shortcut: '' } : other)))
            }}
          />
          <span className="row" style={{ gap: 0 }}>
            <button className="icon-btn" title={t('Move up')} disabled={index === 0} onClick={() => move(index, -1)}>
              <ArrowUp size={14} />
            </button>
            <button className="icon-btn" title={t('Move down')} disabled={index === honorifics.length - 1} onClick={() => move(index, 1)}>
              <ArrowDown size={14} />
            </button>
            <button className="icon-btn" title={t('Remove')} onClick={() => update(honorifics.filter((other) => other.id !== entry.id))}>
              <Trash2 size={14} />
            </button>
          </span>
        </div>
      ))}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn small" onClick={() => update([...honorifics, { id: crypto.randomUUID(), arabic: '', transliteration: '', quick: false, shortcut: '' }])}>
          <Plus size={14} /> {t('Add honorific')}
        </button>
        <button
          className="btn small ghost"
          onClick={async () => {
            if (await confirmDialog({ title: t('Restore the default honorifics?'), message: t('Your custom honorifics and shortcuts will be replaced by the original list.'), confirmLabel: t('Restore') })) update(defaultHonorifics())
          }}
        >
          {t('Restore defaults')}
        </button>
      </div>
    </>
  )
}

// ───────────────────────── Shortcuts ─────────────────────────

function Shortcuts(): ReactNode {
  const t = useT()
  const overrides = useSettings((state) => state.settings.shortcuts)
  const honorifics = useSettings((state) => state.settings.honorifics)
  const commands = getAppCommands()
  const setChord = (id: string, chord: string): void => {
    const taken = commands.find((command) => command.id !== id && effectiveChord(command) === chord && chord) ?? null
    const honorific = chord ? honorifics.find((entry) => entry.shortcut === chord) : undefined
    if (taken || honorific) {
      toast(t('“{chord}” is already used by {name}.', { chord: keyLabel(chord), name: taken ? t(taken.title) : honorific!.arabic }), 'error')
      return
    }
    updateSettings({ shortcuts: { ...overrides, [id]: chord } })
  }
  return (
    <>
      <h3>{t('Keyboard shortcuts')}</h3>
      <h4>{t('Application')}</h4>
      {commands.map((command) => (
        <div key={command.id} className="shortcut-row">
          <span className="grow">{t(command.title)}</span>
          {overrides[command.id] !== undefined && overrides[command.id] !== command.defaultChord && (
            <button
              className="btn small ghost"
              onClick={() => {
                const next = { ...overrides }
                delete next[command.id]
                updateSettings({ shortcuts: next })
              }}
            >
              {t('Reset')}
            </button>
          )}
          <ChordButton value={overrides[command.id] ?? command.defaultChord} onChange={(chord) => setChord(command.id, chord)} />
        </div>
      ))}
      <h4>{t('Honorifics')}</h4>
      <p className="hint">{t('Honorific shortcuts are set in the Honorifics section.')}</p>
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
            <span className="kbd">{keyLabel(entry.shortcut)}</span>
          </div>
        ))}
      <h4>{t('Editing')}</h4>
      {EDITOR_SHORTCUTS.map((entry) => (
        <div key={entry.title} className="shortcut-row">
          <span className="grow">{t(entry.title)}</span>
          <span className="kbd">{keyLabel(entry.chord)}</span>
        </div>
      ))}
    </>
  )
}

// ───────────────────────── Backup ─────────────────────────

const formatSize = (bytes: number): string => (bytes > 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`)

function Backup(): ReactNode {
  const t = useT()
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
        toast(chooseLocation ? t('Data exported to {path}', { path }) : t('Backup created'), 'success', { label: t('Show in folder'), run: () => void window.athar.api.showItemInFolder(path) })
      } else if (result.error) toast(t('Backup failed: {error}', { error: result.error }), 'error')
      refresh()
    } catch (error) {
      reportError(error, t('Backup failed'))
    } finally {
      setBusy(false)
    }
  }

  const restore = async (file: string | null): Promise<void> => {
    const confirmed = await confirmDialog({
      title: t('Restore from a backup?'),
      message: t('Your library will be replaced by the contents of the backup. The current library is not deleted — it is moved aside next to the data folder, so it can be recovered if you change your mind.'),
      confirmLabel: file ? t('Restore this backup') : t('Choose backup…')
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await saveEverything()
      if (!(await mayLoseUnsaved(t('Restore anyway')))) return
      // From here until the window reloads with the restored library, nothing from the old one may be written.
      suspendSaving(true)
      const result = await window.athar.api.restoreBackup(file)
      if (!result.ok) suspendSaving(false)
      if (result.error) toast(t('Restore failed: {error}', { error: result.error }), 'error')
    } catch (error) {
      suspendSaving(false)
      reportError(error, t('Restore failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h3>{t('Backup & data')}</h3>
      <p className="hint" style={{ marginTop: -6 }}>
        {t('Everything is stored on this computer. A backup is a single file containing all folders, notes, handwriting, version history, imported PDFs with their annotations, templates and settings.')}
      </p>
      <div className="row" style={{ flexWrap: 'wrap', margin: '10px 0 4px' }}>
        <button className="btn primary" disabled={busy} onClick={() => void create(false)}>
          {t('Create backup now')}
        </button>
        <button className="btn" disabled={busy} onClick={() => void create(true)}>
          {t('Export all data…')}
        </button>
        <button className="btn" disabled={busy} onClick={() => void restore(null)}>
          {t('Restore from file…')}
        </button>
        {busy && <div className="spinner" />}
      </div>

      <h4>{t('Automatic backups')}</h4>
      <div className="field-row">
        <label>{t('Back up automatically')}</label>
        <Segmented
          value={settings.backup.auto}
          onChange={(auto) => updateSettings({ backup: { ...settings.backup, auto } })}
          options={[
            { value: 'off', label: t('Off') },
            { value: 'daily', label: t('Daily') },
            { value: 'weekly', label: t('Weekly') }
          ]}
        />
      </div>
      <div className="field-row">
        <label>{t('Keep the last')}</label>
        <select className="field" style={{ flex: 'none', width: 90 }} value={settings.backup.keep} onChange={(event) => updateSettings({ backup: { ...settings.backup, keep: Number(event.target.value) } })}>
          {[3, 5, 10, 20].map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
        <span className="hint">{t('automatic backups (manual backups are never removed)')}</span>
      </div>
      <div className="field-row">
        <label>{t('Backup folder')}</label>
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
          {t('Change…')}
        </button>
        {settings.backup.folder && (
          <button className="btn small ghost" onClick={() => updateSettings({ backup: { ...settings.backup, folder: '' } })}>
            {t('Use default')}
          </button>
        )}
      </div>

      <h4>{t('Backups in this folder')}</h4>
      {backups.length === 0 && <p className="hint">{t('No backups yet.')}</p>}
      {backups.slice(0, 12).map((backup) => (
        <div key={backup.file} className="shortcut-row">
          <span className="grow truncate">{backup.name}</span>
          <span className="hint">
            {formatDate(backup.createdAt)} · {formatSize(backup.sizeBytes)}
          </span>
          <button className="btn small" disabled={busy} onClick={() => void restore(backup.file)}>
            {t('Restore')}
          </button>
        </div>
      ))}

      <h4>{t('Data folder')}</h4>
      <div className="field-row">
        <span className="grow truncate hint" title={info?.dataDir}>
          {info?.dataDir ?? '…'}
        </span>
        <button className="btn small" onClick={() => void window.athar.api.openDataFolder()}>
          {t('Open folder')}
        </button>
      </div>
      <p className="hint">{t('Uninstalling or updating Athar does not remove this folder.')}</p>
    </>
  )
}

// ───────────────────────── About ─────────────────────────

function About({ onShowWelcome }: { onShowWelcome: () => void }): ReactNode {
  const t = useT()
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
      <div className="hint">{t('Version {version}', { version: info?.version ?? '…' })}</div>
      <p style={{ color: 'var(--text-dim)', maxWidth: 480, margin: '14px auto 0', lineHeight: 1.7 }}>
        {t('Athar is a digital study environment for students of Islamic knowledge: a place to organise study materials, read and annotate books, write notes and keep references together.')}
      </p>
      <div className="methodology">{t(METHODOLOGY_STATEMENT)}</div>
      <p className="hint">{t('All documents are stored locally on this computer. Athar works fully offline.')}</p>
      <button className="btn" onClick={onShowWelcome}>
        {t('Show the welcome introduction again')}
      </button>
    </div>
  )
}
