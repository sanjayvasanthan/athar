import { useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { loadSettings } from '../../state/settings'
import { NoteEditor, type DocSource } from '../editor/NoteEditor'

/**
 * Rendered in a hidden window when a note is exported to PDF. It shows only
 * the note's pages (no interface, no gaps) and tells the main process when
 * layout has settled so the window can be printed.
 */
export function PrintView({ noteId }: { noteId: string }): ReactNode {
  useEffect(() => {
    document.documentElement.classList.add('print-mode')
    void loadSettings()
  }, [])

  const source = useMemo<DocSource>(
    () => ({
      key: `print:${noteId}`,
      title: 'Export',
      itemId: noteId,
      load: () => window.athar.api.loadNote(noteId),
      save: async () => undefined
    }),
    [noteId]
  )

  const onReady = useCallback((pageCount: number) => {
    void window.athar.api.printReady(pageCount)
  }, [])

  return <NoteEditor source={source} printMode onPrintReady={onReady} />
}
