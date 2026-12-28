import { isHexColour } from '@shared/accent'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '../i18n'

type Hsv = { h: number; s: number; v: number }

function hexToHsv(hex: string): Hsv {
  const value = parseInt(hex.slice(1), 16)
  const r = ((value >> 16) & 255) / 255
  const g = ((value >> 8) & 255) / 255
  const b = (value & 255) / 255
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: h * 60, s: max ? d / max : 0, v: max }
}

function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number): number => {
    const k = (n + h / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`
}

const SIZE = 172

/**
 * A colour wheel: the hue goes round the circle and the colour grows stronger towards the edge; the slider
 * underneath sets how light or dark it is. Press anywhere on the wheel and drag, and the colour follows the
 * pointer the whole time (it is applied as it changes, so the interface recolours live).
 */
export function ColourWheel({ value, onChange }: { value: string; onChange: (hex: string) => void }): ReactNode {
  const t = useT()
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(isHexColour(value) ? value : '#3fb6a8'))
  const [text, setText] = useState(value)
  const wheel = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  // Only follow the value from outside when it differs from what the wheel itself last sent, so the hue of a
  // grey colour (which a hex code cannot hold) is kept while dragging.
  const sent = useRef(value)
  useEffect(() => {
    if (value === sent.current || !isHexColour(value)) return
    sent.current = value
    setHsv(hexToHsv(value))
    setText(value)
  }, [value])

  const send = (next: Hsv): void => {
    setHsv(next)
    const hex = hsvToHex(next)
    sent.current = hex
    setText(hex)
    onChange(hex)
  }

  const pick = (clientX: number, clientY: number): void => {
    const rect = wheel.current?.getBoundingClientRect()
    if (!rect) return
    const x = clientX - (rect.left + rect.width / 2)
    const y = clientY - (rect.top + rect.height / 2)
    const radius = rect.width / 2
    // Clockwise from the top, as the gradient is drawn.
    const h = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360
    const s = Math.min(1, Math.hypot(x, y) / radius)
    send({ h, s, v: hsv.v })
  }

  const angle = (hsv.h * Math.PI) / 180
  const handleX = Math.sin(angle) * hsv.s * (SIZE / 2)
  const handleY = -Math.cos(angle) * hsv.s * (SIZE / 2)
  const full = hsvToHex({ h: hsv.h, s: hsv.s, v: 1 })

  return (
    <div className="colour-wheel">
      <div
        ref={wheel}
        className={`wheel ${dragging ? 'dragging' : ''}`}
        style={{ width: SIZE, height: SIZE }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
          pick(event.clientX, event.clientY)
        }}
        onPointerMove={(event) => {
          if (dragging) pick(event.clientX, event.clientY)
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
      >
        <div className="wheel-dark" style={{ opacity: 1 - hsv.v }} />
        <span className="wheel-handle" style={{ transform: `translate(${handleX}px, ${handleY}px)`, background: hsvToHex(hsv) }} />
      </div>
      <input
        type="range"
        className="wheel-light"
        min={0}
        max={100}
        value={Math.round(hsv.v * 100)}
        aria-label={t('Brightness')}
        title={t('Brightness')}
        style={{ ['--wheel-full' as string]: full }}
        onChange={(event) => send({ ...hsv, v: Number(event.target.value) / 100 })}
      />
      <div className="row wheel-hex">
        <span className="wheel-chip" style={{ background: hsvToHex(hsv) }} />
        <input
          className="field"
          value={text}
          spellCheck={false}
          maxLength={7}
          aria-label={t('Colour code')}
          onChange={(event) => {
            const raw = event.target.value.trim()
            setText(raw)
            const hex = raw.startsWith('#') ? raw : `#${raw}`
            if (isHexColour(hex)) {
              sent.current = hex.toLowerCase()
              setHsv(hexToHsv(hex))
              onChange(hex.toLowerCase())
            }
          }}
        />
      </div>
    </div>
  )
}
