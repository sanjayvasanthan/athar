import { useId, type ReactNode } from 'react'

interface LogoProps {
  size?: number
  /** `tile` is the full app icon; `mark` is the bare symbol in the accent colour. */
  variant?: 'tile' | 'mark'
  className?: string
}

/**
 * The Athar logo: a pointed arch that reads as the letter A, with an open book
 * as its crossbar. (The same artwork lives in build/logo.svg, from which the
 * Windows icons are generated.)
 */
export function Logo({ size = 28, variant = 'tile', className }: LogoProps): ReactNode {
  const gradient = useId()
  const stroke = variant === 'tile' ? '#ffffff' : 'var(--accent)'
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Athar logo" style={{ flex: 'none', display: 'block' }}>
      {variant === 'tile' && (
        <>
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--logo-top, #8ed4ff)' }} />
              <stop offset="1" style={{ stopColor: 'var(--logo-bottom, #48a8f0)' }} />
            </linearGradient>
          </defs>
          <rect width="512" height="512" rx="116" fill={`url(#${gradient})`} />
        </>
      )}
      <path d="M146 396V268c0-70 62-104 110-170 48 66 110 100 110 170v128" fill="none" stroke={stroke} strokeWidth="42" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M160 338q50-40 96-4q46-36 96 4" fill="none" stroke={stroke} strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
