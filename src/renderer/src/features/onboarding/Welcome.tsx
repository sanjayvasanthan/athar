import { METHODOLOGY_STATEMENT } from '@shared/defaults'
import { BookOpen, FolderTree, Languages, NotebookPen, PenLine } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Logo } from '../../components/Logo'
import { updateSettings, useSettings } from '../../state/settings'
import { t } from '../../i18n'

/**
 * First-launch introduction: what Athar is, its methodology statement, and a
 * choice of interface theme. Shown once; it can be reopened from Settings ▸ About.
 */
export function Welcome({ onDone }: { onDone: () => void }): ReactNode {
  const [step, setStep] = useState(0)
  const theme = useSettings((state) => state.settings.theme)
  const last = step === 2

  return (
    <div
      className="onboarding"
      onKeyDown={(event) => {
        if (event.key === 'Enter') last ? onDone() : setStep(step + 1)
      }}
    >
      <div className="card">
        {step === 0 && (
          <>
            <Logo size={104} />
            <h1>Athar</h1>
            <div className="arabic-name" lang="ar">
              أثر
            </div>
            <p>
              {t('Athar is a digital study environment designed for students of Islamic knowledge — a place to organise your study materials, read and annotate books, write notes in Arabic and English, and keep your references together.')}
            </p>
            <div className="feature-row">
              <span className="feature">
                <FolderTree size={15} /> {t('Your own folders')}
              </span>
              <span className="feature">
                <BookOpen size={15} /> {t('PDF books')}
              </span>
              <span className="feature">
                <NotebookPen size={15} /> {t('Paginated notes')}
              </span>
              <span className="feature">
                <Languages size={15} /> {t('Arabic & English')}
              </span>
              <span className="feature">
                <PenLine size={15} /> {t('Handwriting')}
              </span>
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <Logo size={64} />
            <div className="eyebrow" style={{ marginTop: 22 }}>
              {t('Our methodology')}
            </div>
            <div className="methodology" dir="ltr" lang="en">{METHODOLOGY_STATEMENT}</div>
          </>
        )}
        {step === 2 && (
          <>
            <Logo size={64} />
            <h1 style={{ fontSize: 26, marginBottom: 8 }}>{t('Choose your interface')}</h1>
            <p>{t('Pick a black or a white interface. Your note pages are always white, and you can change this at any time in Settings.')}</p>
            <div className="theme-choice">
              {(['black', 'white'] as const).map((name) => (
                <button key={name} className={`theme-card ${theme === name ? 'on' : ''}`} onClick={() => updateSettings({ theme: name })}>
                  <div className="preview" style={{ background: name === 'black' ? '#050506' : '#edf0f3' }}>
                    <div className="side" style={{ background: name === 'black' ? '#0b0b0c' : '#ffffff' }} />
                    <div className="page" />
                  </div>
                  {name === 'black' ? t('Black') : t('White')}
                </button>
              ))}
            </div>
            <p className="hint">{t('Everything you create is stored on this computer and works without an internet connection.')}</p>
          </>
        )}

        <div className="actions">
          {step > 0 && (
            <button className="btn large ghost" onClick={() => setStep(step - 1)}>
              {t('Back')}
            </button>
          )}
          <button className="btn large primary" autoFocus onClick={() => (last ? onDone() : setStep(step + 1))}>
            {last ? t('Start using Athar') : t('Continue')}
          </button>
        </div>
        <div className="dots">
          {[0, 1, 2].map((index) => (
            <span key={index} className={index === step ? 'on' : ''} />
          ))}
        </div>
      </div>
    </div>
  )
}
