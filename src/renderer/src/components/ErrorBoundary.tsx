import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../i18n'
import { unsavedDocuments } from '../state/autosave'
import { reloadSafely } from '../state/closing'

interface Props {
  children: ReactNode
  /** What failed, shown to the user: "This note", "Athar"… */
  what?: string
}

interface State {
  error: Error | null
}

/** Whether the work really is saved: what was open is written as it goes, which can take a moment, or fail. */
function SavedOrNot(): ReactNode {
  const [unsaved, setUnsaved] = useState(true)
  useEffect(() => {
    const check = (): void => setUnsaved(unsavedDocuments().length > 0)
    const first = setTimeout(check, 60)
    const timer = setInterval(check, 500)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [])
  return <p className="hint">{unsaved ? t('Saving your latest changes. Leave Athar open until this message changes.') : t('Your work is saved. Try again, and if it keeps happening, restart Athar.')}</p>
}

/**
 * Keeps a crash in one part of the interface from blanking the whole window.
 * Notes are saved continuously, so reopening the part that failed loses nothing.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Interface error', error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="error-boundary" role="alert">
        <strong>{t('Something went wrong here.')}</strong>
        <SavedOrNot />
        <pre className="hint">{this.state.error.message}</pre>
        <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
          <button className="btn primary" onClick={() => this.setState({ error: null })}>
            {t('Try again')}
          </button>
          <button className="btn" onClick={() => void reloadSafely()}>
            {t('Reload Athar')}
          </button>
        </div>
      </div>
    )
  }
}
