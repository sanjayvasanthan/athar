import type { Editor } from '@tiptap/core'
import type { ContextMenuInfo } from '@shared/ipc'
import { ClipboardPaste, Copy, Link2, MessageSquarePlus, RemoveFormatting, Scissors, SpellCheck, TextSelect } from 'lucide-react'
import { keyLabel, t } from '../../i18n'
import { type MenuEntry, useUI } from '../../state/ui'
import { openLinkDialog, tableMenuItems } from './Toolbar'

/** Tiptap keeps a reference to itself on its root element. */
function editorAt(element: Element | null): Editor | null {
  const root = element?.closest('.ProseMirror') as (HTMLElement & { editor?: Editor }) | null
  return root?.editor ?? null
}

const edit = (command: 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle' | 'selectAll') => () => void window.athar.api.editCommand(command)

/**
 * The right-click menu, as in Google Docs: spelling suggestions from the
 * computer's dictionary first, then clipboard commands, then note commands
 * (link, comment, clear formatting) and table options inside a table.
 */
export function showContextMenu(info: ContextMenuInfo): void {
  const element = document.elementFromPoint(info.x, info.y)
  const editor = editorAt(element)
  const items: MenuEntry[] = []

  if (info.misspelledWord) {
    if (info.suggestions.length) {
      for (const suggestion of info.suggestions) items.push({ label: suggestion, icon: <SpellCheck size={15} />, onSelect: () => void window.athar.api.replaceMisspelling(suggestion) })
    } else {
      items.push({ label: t('No spelling suggestions'), disabled: true, onSelect: () => undefined })
    }
    items.push({ label: t('Add “{word}” to dictionary', { word: info.misspelledWord }), onSelect: () => void window.athar.api.addToDictionary(info.misspelledWord) })
    items.push({ separator: true })
  }

  if (info.isEditable) {
    const hasSelection = !!info.selectionText
    items.push(
      { label: t('Cut'), icon: <Scissors size={15} />, shortcut: keyLabel('Ctrl+X'), disabled: !hasSelection, onSelect: edit('cut') },
      { label: t('Copy'), icon: <Copy size={15} />, shortcut: keyLabel('Ctrl+C'), disabled: !hasSelection, onSelect: edit('copy') },
      { label: t('Paste'), icon: <ClipboardPaste size={15} />, shortcut: keyLabel('Ctrl+V'), onSelect: edit('paste') },
      { label: t('Paste without formatting'), shortcut: keyLabel('Ctrl+Shift+V'), onSelect: edit('pasteAndMatchStyle') }
    )
    if (editor?.view.dom.classList.contains('note-content')) {
      items.push(
        { separator: true },
        { label: t('Insert link'), icon: <Link2 size={15} />, shortcut: keyLabel('Ctrl+K'), onSelect: () => openLinkDialog(editor) },
        { label: t('Comment'), icon: <MessageSquarePlus size={15} />, shortcut: keyLabel('Ctrl+Alt+M'), disabled: editor.state.selection.empty, onSelect: () => window.dispatchEvent(new CustomEvent('athar:add-comment')) },
        { label: t('Clear formatting'), icon: <RemoveFormatting size={15} />, shortcut: keyLabel('Ctrl+\\'), onSelect: () => editor.chain().focus().unsetAllMarks().run() }
      )
      if (editor.isActive('table')) items.push({ separator: true }, { label: t('Table'), submenu: tableMenuItems(editor) })
    }
    items.push({ separator: true }, { label: t('Select all'), icon: <TextSelect size={15} />, shortcut: keyLabel('Ctrl+A'), onSelect: edit('selectAll') })
  } else if (info.selectionText) {
    items.push({ label: t('Copy'), icon: <Copy size={15} />, shortcut: keyLabel('Ctrl+C'), onSelect: edit('copy') })
  }

  if (items.length) useUI.setState({ contextMenu: { x: info.x, y: info.y, items } })
}
