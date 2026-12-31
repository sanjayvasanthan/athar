import { METHODOLOGY_STATEMENT } from '@shared/defaults'
import type { AccentName, LookName, ThemeName } from '@shared/types'
import { useState, type ReactNode } from 'react'
import { ACCENTS, AccentLabel, CustomAccentPopover, WHEEL_GRADIENT, accentColor, accentPreview } from '../../components/Accent'
import { Logo } from '../../components/Logo'
import { Backdrop } from '../../components/Backdrop'
import { StarField } from '../../components/Galaxy'
import { useT } from '../../i18n'
import { updateSettings, useSettings } from '../../state/settings'

const STEPS = 5

/**
 * First-launch introduction: what Athar is, its methodology statement, a light or dark interface, its colour
 * and its look (Classic or Ripple). Shown once; it can be reopened from Settings ▸ About. It is shown in the
 * computer's language (the interface language can be changed later in Settings).
 */
export function Welcome({ onDone }: { onDone: () => void }): ReactNode {
  const t = useT()
  const [step, setStep] = useState(0)
  // Which way the steps are moving, so the next one slides in from the matching side.
  const [direction, setDirection] = useState<'forward' | 'back'>('forward')
  const [leaving, setLeaving] = useState(false)
  const [wheelAt, setWheelAt] = useState<DOMRect | null>(null)
  const theme = useSettings((state) => state.settings.theme)
  const accent = useSettings((state) => state.settings.accent)
  const custom = useSettings((state) => state.settings.customAccent)
  const look = useSettings((state) => state.settings.look)
  const last = step === STEPS - 1

  const go = (next: number): void => {
    setDirection(next > step ? 'forward' : 'back')
    setWheelAt(null)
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
        if (event.key === 'Enter' && !(event.target as Element).closest('select, input')) last ? finish() : go(step + 1)
      }}
    >
      <Backdrop intro />
      <StarField />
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
                {t('Athar is a digital study environment designed for students of Islamic knowledge — a place to organise your study materials, read and annotate books, write notes, and keep your references together.')}
              </p>
            </>
          )}
          {step === 1 && (
            <>
              <Logo size={64} />
              <div className="eyebrow" style={{ marginTop: 22 }}>
                {t('Our methodology')}
              </div>
              <div className="methodology">{t(METHODOLOGY_STATEMENT)}</div>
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
                    <ThemePreview theme={name} accent={accent} custom={custom} />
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
              <p>{t('Pick the colour of the interface, the logo included, or choose Custom to pick your own on a colour wheel. You can change it at any time in Settings.')}</p>
              <div className="theme-choice colours">
                {ACCENTS.map((name) => (
                  <button
                    key={name}
                    className={`theme-card ${accent === name ? 'on' : ''}`}
                    onClick={(event) => {
                      updateSettings({ accent: name })
                      if (name === 'custom') setWheelAt(event.currentTarget.getBoundingClientRect())
                    }}
                  >
                    <ThemePreview theme={theme} accent={name} custom={custom} wheel={name === 'custom'} />
                    <span className="row" style={{ justifyContent: 'center' }}>
                      <AccentLabel accent={name} />
                    </span>
                  </button>
                ))}
              </div>
              {wheelAt && <CustomAccentPopover anchor={wheelAt} onClose={() => setWheelAt(null)} />}
            </>
          )}
          {step === 4 && (
            <>
              <Logo size={64} />
              <h1 style={{ fontSize: 26, marginBottom: 8 }}>{t('Choose your look')}</h1>
              <p>{t('Classic has clean, defined edges. Ripple blends everything softly, glows around what you choose, and ripples gently where you click. Galaxy sets everything among slowly drifting stars, and a faint ripple of stars spreads where you click.')}</p>
              <div className="theme-choice">
                {(['classic', 'ripple', 'galaxy'] as const).map((name) => (
                  <button key={name} className={`theme-card look-card ${look === name ? 'on' : ''}`} onClick={() => updateSettings({ look: name })}>
                    <LookPreview theme={theme} accent={accent} custom={custom} look={name} />
                    {name === 'galaxy' ? t('Galaxy') : name === 'ripple' ? t('Ripple') : t('Classic')}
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
function ThemePreview({ theme, accent, custom, wheel }: { theme: ThemeName; accent: AccentName; custom: string; wheel?: boolean }): ReactNode {
  const colours = accentPreview(accent, theme, custom)
  return (
    <div className="preview" style={{ background: colours.window, ['--accent' as string]: accentColor(accent, theme, custom) }}>
      <div className="side" style={{ background: colours.chrome }} />
      <div className="page" />
      {/* The custom colour's card carries a small colour wheel, so it is clear it can be picked. */}
      {wheel && <span className="preview-wheel" style={{ background: WHEEL_GRADIENT }} />}
    </div>
  )
}

/** The same miniature window drawn in a look: Classic's defined edges, Ripple's blending, glow and ripples, or Galaxy's stars. */
function LookPreview({ theme, accent, custom, look }: { theme: ThemeName; accent: AccentName; custom: string; look: LookName }): ReactNode {
  const colours = accentPreview(accent, theme, custom)
  return (
    <div
      className={`preview look-${look}`}
      style={{
        background: colours.window,
        ['--accent' as string]: accentColor(accent, theme, custom),
        ['--chrome-colour' as string]: colours.chrome
      }}
    >
      <div className="side" style={{ background: colours.chrome }}>
        <span className="item" />
        <span className="item chosen" />
        <span className="item" />
      </div>
      <div className="page" />
      {look === 'ripple' && (
        <span className="ripples" aria-hidden>
          <span />
          <span />
        </span>
      )}
      {look === 'galaxy' && (
        <span className="stars" aria-hidden>
          <svg viewBox="0 0 40 40">
            <circle cx="35.0" cy="20.0" r="0.9" />
            <circle cx="32.6" cy="30.5" r="0.7" />
            <circle cx="23.3" cy="37.5" r="0.9" />
            <circle cx="17.3" cy="39.0" r="0.7" />
            <circle cx="8.9" cy="30.1" r="0.9" />
            <circle cx="3.6" cy="20.7" r="0.7" />
            <circle cx="2.9" cy="15.0" r="0.9" />
            <circle cx="9.3" cy="4.1" r="0.7" />
            <circle cx="21.5" cy="5.1" r="0.9" />
            <circle cx="26.8" cy="5.1" r="0.7" />
            <circle cx="36.0" cy="12.2" r="0.9" />
          </svg>
        </span>
      )}
    </div>
  )
}
