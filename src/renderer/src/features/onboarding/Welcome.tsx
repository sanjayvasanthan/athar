import { METHODOLOGY_STATEMENT } from '@shared/defaults'
import type { AccentName, LookName, ThemeName } from '@shared/types'
import { BookOpen, FolderTree, Languages, NotebookPen, PenLine } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ACCENTS, ACCENT_PREVIEW, AccentLabel, accentColor } from '../../components/Accent'
import { Logo } from '../../components/Logo'
import { updateSettings, useSettings } from '../../state/settings'
import { t } from '../../i18n'

const STEPS = 5

/**
 * First-launch introduction: what Athar is, its methodology statement, a light or dark interface, its
 * colour and its look (Classic or Water). Shown once; it can be reopened from Settings ▸ About.
 */
export function Welcome({ onDone }: { onDone: () => void }): ReactNode {
  const [step, setStep] = useState(0)
  // Which way the steps are moving, so the next one slides in from the matching side.
  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  const [leaving, setLeaving] = useState(false)
  const theme = useSettings((state) => state.settings.theme)
  const accent = useSettings((state) => state.settings.accent)
  const look = useSettings((state) => state.settings.look)
  const last = step === STEPS - 1

  const go = (next: number): void => {
    setDirection(next > step ? 'forward' : 'back')
    setStep(next)
  }
  /** The introduction fades away into the app before it is removed. */
  const finish = (): void => {
    if (leaving) return
    setLeaving(true)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setTimeout(onDone, reduced ? 0 : 380)
  }

  return (
    <div
      className={`onboarding ${leaving ? 'leaving' : ''}`}
      onKeyDown={(event) => {
        if (event.key === 'Enter') last ? finish() : go(step + 1)
      }}
    >
      {/* Only a strip along the top moves the window, so nothing on the card can ever act as a title bar. */}
      <div className="ob-drag" />
      <div className="card">
        <div key={step} className={`ob-step ${direction}`}>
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
              <h1 style={{ fontSize: 26, marginBottom: 8 }}>{t('Light or dark?')}</h1>
              <p>{t('Pick a light or a dark interface. It changes the app around your notes, not the notes themselves, and you can change it at any time in Settings.')}</p>
              <div className="theme-choice">
                {(['white', 'black'] as const).map((name) => (
                  <button key={name} className={`theme-card ${theme === name ? 'on' : ''}`} onClick={() => updateSettings({ theme: name })}>
                    <ThemePreview theme={name} accent={accent} />
                    {name === 'black' ? t('Dark') : t('Light')}
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <Logo size={64} />
              <h1 style={{ fontSize: 26, marginBottom: 8 }}>{t('Choose your colour')}</h1>
              <p>{t('Pick the colour of the interface, the logo included. You can change it at any time in Settings.')}</p>
              <div className="theme-choice colours">
                {ACCENTS.map((name) => (
                  <button key={name} className={`theme-card ${accent === name ? 'on' : ''}`} onClick={() => updateSettings({ accent: name })}>
                    <ThemePreview theme={theme} accent={name} />
                    <span className="row" style={{ justifyContent: 'center' }}>
                      <AccentLabel accent={name} />
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 4 && (
            <>
              <Logo size={64} />
              <h1 style={{ fontSize: 26, marginBottom: 8 }}>{t('Choose your look')}</h1>
              <p>{t('Classic has clean, defined edges. Water blends everything softly, glows around what you choose, and ripples gently where you click.')}</p>
              <div className="theme-choice">
                {(['classic', 'water'] as const).map((name) => (
                  <button key={name} className={`theme-card look-card ${look === name ? 'on' : ''}`} onClick={() => updateSettings({ look: name })}>
                    <LookPreview theme={theme} accent={accent} look={name} />
                    {name === 'water' ? t('Water') : t('Classic')}
                  </button>
                ))}
              </div>
              <p className="hint">{t('Everything you create is stored on this computer and works without an internet connection.')}</p>
            </>
          )}
        </div>

        <div className="actions">
          {step > 0 && (
            <button className="btn large ghost" onClick={() => go(step - 1)}>
              {t('Back')}
            </button>
          )}
          <button className="btn large primary" autoFocus onClick={() => (last ? finish() : go(step + 1))}>
            {last ? t('Start using Athar') : t('Continue')}
          </button>
        </div>
        <div className="dots">
          {Array.from({ length: STEPS }, (_, index) => (
            <span key={index} className={index === step ? 'on' : ''} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** A miniature window: the library down the side and a page, in the given theme and colour. */
function ThemePreview({ theme, accent }: { theme: ThemeName; accent: AccentName }): ReactNode {
  const colours = ACCENT_PREVIEW[accent][theme]
  return (
    <div className="preview" style={{ background: colours.window, ['--accent' as string]: accentColor(accent, theme) }}>
      <div className="side" style={{ background: colours.chrome }} />
      <div className="page" />
    </div>
  )
}

/** The same miniature window drawn in a look: Classic's defined edges, or Water's blending, glow and ripples. */
function LookPreview({ theme, accent, look }: { theme: ThemeName; accent: AccentName; look: LookName }): ReactNode {
  const colours = ACCENT_PREVIEW[accent][theme]
  return (
    <div className={`preview look-${look}`} style={{ background: colours.window, ['--accent' as string]: accentColor(accent, theme), ['--chrome-colour' as string]: colours.chrome }}>
      <div className="side" style={{ background: colours.chrome }}>
        <span className="item" />
        <span className="item chosen" />
        <span className="item" />
      </div>
      <div className="page" />
      {look === 'water' && (
        <span className="ripples" aria-hidden>
          <span />
          <span />
        </span>
      )}
    </div>
  )
}
