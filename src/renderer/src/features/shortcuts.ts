import { useSettings } from '../state/settings'
import { insertHonorific } from './islamic/honorifics'

/** An application-level command that can be bound to a keyboard shortcut. */
export interface AppCommand {
  id: string
  title: string
  defaultChord: string
  run: () => void
}

/** Shortcuts built into the note editor, listed in Settings for reference. */
export const EDITOR_SHORTCUTS: { title: string; chord: string }[] = [
  { title: 'Bold', chord: 'Ctrl+B' },
  { title: 'Italic', chord: 'Ctrl+I' },
  { title: 'Underline', chord: 'Ctrl+U' },
  { title: 'Strikethrough', chord: 'Ctrl+Shift+S' },
  { title: 'Undo / Redo', chord: 'Ctrl+Z / Ctrl+Y' },
  { title: 'Title, Heading 1–3', chord: 'Ctrl+Alt+1 … 4' },
  { title: 'Bulleted list / Numbered list', chord: 'Ctrl+Shift+8 / Ctrl+Shift+7' },
  { title: 'Indent / outdent list item', chord: 'Tab / Shift+Tab' },
  { title: 'Align left, centre, right, justify', chord: 'Ctrl+Shift+L / E / R / J' },
  { title: 'Right-to-left / left-to-right paragraph', chord: 'Ctrl+Alt+R / Ctrl+Alt+L' },
  { title: 'Insert Qur’an quotation', chord: 'Ctrl+Alt+Q' },
  { title: 'Insert ḥadīth quotation', chord: 'Ctrl+Alt+H' },
  { title: 'Insert scholar quotation', chord: 'Ctrl+Alt+S' },
  { title: 'Shaded box', chord: 'Ctrl+Alt+C' },
  { title: 'Insert footnote / return to the text', chord: 'Ctrl+Alt+F' },
  { title: 'Insert link', chord: 'Ctrl+K' },
  { title: 'Page break', chord: 'Ctrl+Enter' },
  { title: 'Find in document', chord: 'Ctrl+F' },
  { title: 'Handwriting / annotation mode', chord: 'Ctrl+D' },
  { title: 'Zoom in / out / reset', chord: 'Ctrl+= / Ctrl+− / Ctrl+0' }
]

/** Normalised text for a key press, e.g. "Ctrl+Shift+F". Returns '' for a bare modifier. */
export function chordFromEvent(event: KeyboardEvent): string {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(event.key)) return ''
  let key: string
  // Physical key for letters and digits, so shortcuts work on Arabic and other keyboard layouts.
  if (/^Key[A-Z]$/.test(event.code)) key = event.code.slice(3)
  else if (/^Digit\d$/.test(event.code)) key = event.code.slice(5)
  else if (event.key === ' ') key = 'Space'
  else key = event.key.length === 1 ? event.key.toUpperCase() : event.key
  const parts: string[] = []
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  parts.push(key)
  return parts.join('+')
}

let commands: AppCommand[] = []

export function setAppCommands(next: AppCommand[]): void {
  commands = next
}

export function getAppCommands(): AppCommand[] {
  return commands
}

export function effectiveChord(command: AppCommand): string {
  return useSettings.getState().settings.shortcuts[command.id] ?? command.defaultChord
}

/** Global key handler: honorific shortcuts first, then application commands. */
export function handleGlobalKey(event: KeyboardEvent): void {
  if (event.defaultPrevented) return
  const chord = chordFromEvent(event)
  if (!chord || !/Ctrl|Alt|^F\d+$/.test(chord)) return
  const { honorifics } = useSettings.getState().settings
  const honorific = honorifics.find((entry) => entry.shortcut && entry.shortcut === chord)
  if (honorific) {
    event.preventDefault()
    event.stopPropagation()
    insertHonorific(honorific)
    return
  }
  const command = commands.find((entry) => effectiveChord(entry) === chord)
  if (command) {
    event.preventDefault()
    event.stopPropagation()
    // What a command would act on is out of sight behind an open box or the introduction, so it waits until that is closed.
    if (!document.querySelector('.dialog-slot:not(.closing), .onboarding')) command.run()
  }
}
