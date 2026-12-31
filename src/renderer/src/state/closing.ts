import { confirmDialog } from '../components/ui'
import { t } from '../i18n'
import { flushAllSessions, unsavedDocuments } from './autosave'
import { flushSettings } from './settings'
import { flushWorkspace } from './workspace'

/** Write everything that is pending: documents, settings and the open tabs. */
export async function saveEverything(): Promise<void> {
  await Promise.allSettled([flushAllSessions(), flushSettings(), flushWorkspace()])
}

/** Ask before going on without changes that could not be saved. True when there are none, or the user accepts it. */
export async function mayLoseUnsaved(confirmLabel: string): Promise<boolean> {
  const names = unsavedDocuments()
  if (!names.length) return true
  return confirmDialog({
    title: t('Some changes are not saved'),
    message: t('Athar could not save: {names}. Check that the disk is not full and that the data folder can be written to. If you continue, those changes are lost.', { names: names.map((name) => `“${name}”`).join(', ') }),
    confirmLabel,
    cancelLabel: t('Go back'),
    danger: true,
    cautious: true
  })
}

/** Reload the window without losing anything typed in the last moments. */
export async function reloadSafely(): Promise<void> {
  await saveEverything()
  location.reload()
}

/**
 * The window is closing. This listens from the moment the page loads rather than from inside the interface, so it
 * still answers if the interface itself failed.
 */
export function answerClosing(): void {
  window.athar.onEvent((event) => {
    if (event.type !== 'flush-saves') return
    void (async () => {
      await window.athar.api.closing()
      let close = true
      try {
        await saveEverything()
        close = await mayLoseUnsaved(t('Close without saving'))
      } finally {
        await window.athar.api.flushed(close)
      }
    })()
  })
}
