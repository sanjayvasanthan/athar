import type { Editor } from '@tiptap/core'
import type { Honorific } from '@shared/types'
import { toast } from '../../state/ui'
import { t } from '../../i18n'

/**
 * Honorific quick-insert, available everywhere in the app.
 *
 * In a note the phrase is inserted through the editor (so it carries the
 * honorific mark and correct direction). In any other text field — search
 * boxes, rename fields, dialogs, PDF text notes — it is typed at the caret
 * like ordinary text. Nothing that is already there is replaced.
 */
let activeEditor: Editor | null = null

export function setActiveEditor(editor: Editor | null): void {
  activeEditor = editor
}

export function clearActiveEditor(editor: Editor): void {
  if (activeEditor === editor) activeEditor = null
}

function isTextField(element: Element | null): element is HTMLInputElement | HTMLTextAreaElement {
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled
  if (element instanceof HTMLInputElement) {
    return ['text', 'search', ''].includes(element.type) && !element.readOnly && !element.disabled
  }
  return false
}

/**
 * `target` is the editor whose toolbar was used; keyboard shortcuts pass none and go to the focused field
 * or the note last typed in.
 */
export function insertHonorific(honorific: Honorific, target?: Editor | null): boolean {
  if (target && !target.isDestroyed && target.isEditable) return target.chain().focus().insertHonorific(honorific.arabic).run()
  const focused = document.activeElement
  if (isTextField(focused)) {
    // Collapse to the end of any selection so existing text is never overwritten.
    const end = focused.selectionEnd ?? focused.value.length
    focused.setSelectionRange(end, end)
    const before = focused.value.slice(0, end)
    const spacer = before && !/\s$/.test(before) ? ' ' : ''
    document.execCommand('insertText', false, spacer + honorific.arabic)
    return true
  }
  const editor = activeEditor
  if (editor && !editor.isDestroyed && editor.isEditable && (editor.isFocused || focused === document.body || editor.view.dom.closest('.note-pane')?.contains(focused))) {
    return editor.commands.insertHonorific(honorific.arabic)
  }
  toast(t('Click where you want the honorific to go first — in a note or any text field.'))
  return false
}
