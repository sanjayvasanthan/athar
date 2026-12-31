import { normalize } from '@shared/text'
import { Check, Search } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Dialog } from '../../components/ui'
import { FONTS, installedFonts } from '../../fonts/fonts'
import { useScriptSample, useT } from '../../i18n'
import { updateSettings, useSettings } from '../../state/settings'

/**
 * "More fonts", as in Google Docs: browse every font installed on this computer
 * (plus Athar's own) and tick the ones to keep at the top of the font menu.
 */
export function MoreFontsDialog({ onClose, onPick }: { onClose: () => void; onPick?: (name: string) => void }): ReactNode {
  const t = useT()
  const myFonts = useSettings((state) => state.settings.myFonts)
  const [chosen, setChosen] = useState<string[]>(myFonts)
  const [all, setAll] = useState<string[] | null>(null)
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<'all' | 'arabic'>('all')
  const [sample, setSample] = useState('')

  useEffect(() => {
    void installedFonts().then((installed) => {
      const bundled = FONTS.filter((font) => font.source === 'bundled').map((font) => font.name)
      setAll([...new Set([...installed, ...bundled])].sort((a, b) => a.localeCompare(b)))
    })
  }, [])

  const arabicCapable = useMemo(() => new Set(FONTS.filter((font) => font.arabic).map((font) => font.name)), [])
  const list = useMemo(() => {
    const needle = normalize(query)
    return (all ?? []).filter((name) => (!needle || normalize(name).includes(needle)) && (show === 'all' || arabicCapable.has(name) || /arab|naskh|kufi|nastaliq|amiri|scheherazade|tahoma|traditional|sakkal|simplified|urdu|majalla|uthman|lateef|harmattan|cairo|tajawal|almarai|lalezar/i.test(name)))
  }, [all, query, show, arabicCapable])

  const toggle = (name: string): void => setChosen((current) => (current.includes(name) ? current.filter((entry) => entry !== name) : [...current, name]))
  const submit = (): void => {
    updateSettings({ myFonts: chosen })
    onClose()
  }
  // Urdu, Persian and Bengali interfaces preview their own script; otherwise English with Arabic.
  const scriptSample = useScriptSample()
  const previewText = sample || `Knowledge before speech — ${scriptSample && !scriptSample.startsWith('العلم') ? scriptSample : 'العلم قبل القول والعمل'}`

  return (
    <Dialog
      title={t('Fonts')}
      size="xwide"
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <span className="hint left">{t('Fonts you tick appear at the top of the font menu.')}</span>
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" onClick={submit}>
            {t('OK')}
          </button>
        </>
      }
    >
      <div className="more-fonts">
        <div className="more-fonts-list">
          <div className="row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
            <span className="search-inline grow">
              <Search size={14} />
              <input className="field" style={{ width: '100%' }} placeholder={t('Search fonts')} value={query} onChange={(event) => setQuery(event.target.value)} data-autofocus />
            </span>
            <select className="field" value={show} onChange={(event) => setShow(event.target.value as 'all' | 'arabic')}>
              <option value="all">{t('All fonts')}</option>
              <option value="arabic">{t('Arabic fonts')}</option>
            </select>
          </div>
          <input className="field" style={{ width: '100%', marginBottom: 8 }} dir="auto" placeholder={t('Type to preview your own text')} value={sample} onChange={(event) => setSample(event.target.value)} />
          <div className="font-grid">
            {all === null && <div className="spinner" style={{ margin: 20 }} />}
            {list.map((name) => {
              const on = chosen.includes(name)
              const family = name === 'Calibri' ? '"Athar Calibri"' : `"${name}"`
              return (
                <button key={name} className={`font-card ${on ? 'on' : ''}`} onClick={() => toggle(name)} onDoubleClick={() => onPick?.(name)}>
                  <span className="font-card-name">
                    {on && <Check size={13} />} {name}
                  </span>
                  <span className="font-card-sample" dir="auto" style={{ fontFamily: `${family}, sans-serif` }}>
                    {previewText}
                  </span>
                </button>
              )
            })}
            {all !== null && !list.length && <p className="hint">{t('No fonts match.')}</p>}
          </div>
        </div>
        <div className="more-fonts-chosen">
          <div className="form-label">{t('My fonts')}</div>
          {chosen.length === 0 && <p className="hint">{t('None yet.')}</p>}
          {chosen.map((name) => (
            <div key={name} className="trash-row">
              <span className="grow truncate" style={{ fontFamily: `"${name}", sans-serif` }}>
                {name}
              </span>
              <button className="icon-btn" onClick={() => toggle(name)} aria-label={t('Remove')}>
                ×
              </button>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
