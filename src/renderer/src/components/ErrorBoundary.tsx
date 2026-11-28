import { Component, type ErrorInfo, type ReactNode } from 'react'
import { t } from '../i18n'

interface Props {
  children: ReactNode
  /** What failed, shown to the user: "This note", "Athar"… */
  what?: string
}

interface State {
  error: Error | null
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
        <p className="hint">{t('Your work is saved. Try again, and if it keeps happening, restart Athar.')}</p>
        <pre className="hint">{this.state.error.message}</pre>
        <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
          <button className="btn primary" onClick={() => this.setState({ error: null })}>
            {t('Try again')}
          </button>
          <button className="btn" onClick={() => location.reload()}>
            {t('Reload Athar')}
          </button>
        </div>
      </div>
    )
  }
}
