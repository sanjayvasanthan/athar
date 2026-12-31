import { AlertCircle, Check, CheckCircle2, ChevronRight, Info, X } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { closeContextMenu, dismissToast, openDialog, useUI, type MenuEntry } from '../state/ui'
import { t } from '../i18n'
import { mergeRefs, useLeaveRef } from './motion'

// ───────────────────────── Popover ─────────────────────────

interface PopoverProps {
  /** Screen rectangle (or point) the popover is attached to. */
  anchor: { left: number; top: number; right: number; bottom: number }
  onClose: () => void
  children: ReactNode
  className?: string
  align?: 'start' | 'end'
  style?: CSSProperties
}

export function Popover({ anchor, onClose, children, className = '', align = 'start', style }: PopoverProps): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  // Menus and pickers lift away as they close, the way they dropped in.
  const leave = useLeaveRef<HTMLDivElement>({ how: 'lift', duration: 130 })
  const popoverRef = useMemo(() => mergeRefs(ref, leave), [leave])
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const { width, height } = element.getBoundingClientRect()
    const margin = 8
    let left = align === 'end' ? anchor.right - width : anchor.left
    let top = anchor.bottom + 4
    if (top + height > window.innerHeight - margin) {
      const above = anchor.top - height - 4
      top = above >= margin ? above : Math.max(margin, window.innerHeight - height - margin)
    }
    left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - width - margin))
    setPosition({ left, top })
  }, [anchor.left, anchor.top, anchor.right, anchor.bottom, align])

  useEffect(() => {
    const onDown = (event: MouseEvent): void => {
      // While the window cross-fades to a new colour, the fade covers everything for a moment and every click
      // lands on the page itself: that is not a click outside the popover.
      if (event.target === document.documentElement && crossFading()) return
      // Clicks inside any popover (for example an open submenu) do not close this one.
      if (ref.current && !ref.current.contains(event.target as Node) && !(event.target as Element).closest?.('.popover')) onClose()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    // Capture phase so the popover closes even if something stops propagation.
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    // Close when Athar loses focus (switching to another window), like native menus, but not while a colour
    // picker opened from this popover is showing.
    const onBlur = (): void => {
      const active = document.activeElement
      if (active instanceof HTMLInputElement && active.type === 'color' && ref.current?.contains(active)) return
      onClose()
    }
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [onClose])

  // Used from the keyboard, the popover gives the focus back to where it was opened from.
  const held = useRef(false)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    return () => {
      if (held.current && (!document.activeElement || document.activeElement === document.body) && previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div
      ref={popoverRef}
      onFocus={() => (held.current = true)}
      className={`popover ${className}`}
      style={{ left: position?.left ?? -9999, top: position?.top ?? -9999, visibility: position ? 'visible' : 'hidden', ...style }}
    >
      {children}
    </div>,
    document.body
  )
}

interface DropdownProps {
  trigger: (props: { onClick: () => void; open: boolean }) => ReactNode
  children: (close: () => void) => ReactNode
  className?: string
  align?: 'start' | 'end'
}

/** A button that opens a popover underneath itself. */
export function Dropdown({ trigger, children, className, align }: DropdownProps): ReactNode {
  const wrap = useRef<HTMLSpanElement>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const close = useCallback(() => setAnchor(null), [])
  const toggle = (): void => setAnchor((current) => (current ? null : (wrap.current?.getBoundingClientRect() ?? null)))
  return (
    <span ref={wrap} style={{ display: 'inline-flex' }}>
      {trigger({ onClick: toggle, open: anchor !== null })}
      {anchor && (
        <Popover anchor={anchor} onClose={close} className={className} align={align}>
          {children(close)}
        </Popover>
      )}
    </span>
  )
}

// ───────────────────────── Menus ─────────────────────────

/** Up and down move through a menu, right opens the menu inside it and left goes back (mirrored when read from the right). */
function onMenuKey(event: React.KeyboardEvent<HTMLDivElement>): void {
  const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.menu-item:not(:disabled)'))
  const at = entries.indexOf(document.activeElement as HTMLElement)
  if (at < 0) return
  const rtl = document.documentElement.dir === 'rtl'
  if (event.key === 'ArrowDown') entries[(at + 1) % entries.length].focus()
  else if (event.key === 'ArrowUp') entries[(at - 1 + entries.length) % entries.length].focus()
  else if (event.key === 'Home') entries[0].focus()
  else if (event.key === 'End') entries[entries.length - 1].focus()
  else if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') && entries[at].getAttribute('aria-haspopup')) {
    entries[at].click()
    focusLastMenu()
  } else return
  event.preventDefault()
  event.stopPropagation()
}

/** Give the keyboard to the menu that has just been opened with it. */
export function focusLastMenu(): void {
  setTimeout(() => {
    const menus = document.querySelectorAll('.popover .menu')
    menus[menus.length - 1]?.querySelector<HTMLElement>('.menu-item:not(:disabled)')?.focus()
  }, 30)
}

export function MenuList({ items, onDone }: { items: MenuEntry[]; onDone: () => void }): ReactNode {
  const [open, setOpen] = useState<{ index: number; rect: DOMRect } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <div className="menu" role="menu" onMouseLeave={() => clearTimeout(timer.current)} onKeyDown={onMenuKey}>
      {items.map((item, index) => {
        if ('separator' in item) return <div key={index} className="menu-sep" />
        if ('heading' in item) {
          return (
            <div key={index} className="menu-heading">
              {item.heading}
            </div>
          )
        }
        if ('submenu' in item) {
          const show = (element: HTMLElement): void => setOpen({ index, rect: element.getBoundingClientRect() })
          const rtl = document.documentElement.dir === 'rtl'
          return (
            <div key={index}>
              <button
                role="menuitem"
                aria-haspopup="menu"
                className={`menu-item ${open?.index === index ? 'focused' : ''}`}
                disabled={item.disabled}
                onMouseEnter={(event) => {
                  const element = event.currentTarget
                  clearTimeout(timer.current)
                  timer.current = setTimeout(() => show(element), 120)
                }}
                onClick={(event) => show(event.currentTarget)}
              >
                {item.icon}
                <span>{item.label}</span>
                <ChevronRight size={14} className="submenu-arrow" />
              </button>
              {open?.index === index && (
                <Popover align={rtl ? 'end' : 'start'} anchor={{ left: open.rect.right - 4, right: rtl ? open.rect.left + 4 : open.rect.right - 4, top: open.rect.top - 6, bottom: open.rect.top - 10 }} onClose={() => setOpen(null)}>
                  <MenuList items={item.submenu} onDone={onDone} />
                </Popover>
              )}
            </div>
          )
        }
        return (
          <button
            key={index}
            role="menuitem"
            className={`menu-item ${item.danger ? 'danger' : ''}`}
            disabled={item.disabled}
            onMouseEnter={() => {
              clearTimeout(timer.current)
              timer.current = setTimeout(() => setOpen(null), 150)
            }}
            onClick={() => {
              onDone()
              item.onSelect()
            }}
          >
            {item.icon}
            <span className={item.arabic ? 'arabic' : undefined} dir={item.arabic ? 'auto' : undefined}>
              {item.label}
            </span>
            {item.checked && <Check size={14} className="check" />}
            {item.shortcut && <span className="shortcut">{item.shortcut}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function ContextMenuHost(): ReactNode {
  const menu = useUI((state) => state.contextMenu)
  if (!menu) return null
  const anchor = { left: menu.x, right: menu.x, top: menu.y, bottom: menu.y }
  return (
    <Popover anchor={anchor} onClose={closeContextMenu}>
      <MenuList items={menu.items} onDone={closeContextMenu} />
    </Popover>
  )
}

// ───────────────────────── Dialogs ─────────────────────────

interface DialogProps {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'normal' | 'wide' | 'xwide'
  /** Called when the user presses Enter outside a multi-line field. */
  onSubmit?: () => void
}

export function Dialog({ title, onClose, children, footer, size = 'normal', onSubmit }: DialogProps): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const focusable = ref.current?.querySelector<HTMLElement>('[data-autofocus], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), button.primary:not(:disabled)')
    // With nothing to focus yet, the dialog itself takes it, so keys never reach the note underneath.
    ;(focusable ?? ref.current)?.focus()
    if (focusable instanceof HTMLInputElement) focusable.select()
    // The dialog is removed only after it fades out, so give focus back only if it is still in the dialog:
    // if the user has already clicked into a note meanwhile, leave them there.
    const dialog = ref.current
    return () => {
      const active = document.activeElement
      if (!active || active === document.body || dialog?.contains(active)) previous?.focus?.()
    }
  }, [])
  // Escape closes the top-most dialog even when keyboard focus has wandered outside it.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      // Something in the dialog has used the key. (The note underneath always claims Escape, so that does not count.)
      if (event.defaultPrevented && ref.current?.contains(event.target as Node)) return
      const backdrops = document.querySelectorAll('.dialog-backdrop')
      if (backdrops[backdrops.length - 1] !== ref.current?.parentElement) return
      if (document.querySelector('.popover')) return
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        } else if (event.key === 'Enter' && onSubmit && !(event.target instanceof HTMLTextAreaElement) && !event.shiftKey) {
          if (event.target instanceof HTMLButtonElement) return
          event.preventDefault()
          onSubmit()
        }
        // Keep shortcuts typed inside a dialog from reaching the editor underneath.
        event.stopPropagation()
      }}
    >
      <div ref={ref} className={`dialog ${size === 'normal' ? '' : size}`} role="dialog" aria-modal="true" tabIndex={-1} style={{ outline: 'none' }}>
        <div className="dialog-head">
          <span>{title}</span>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} title={t('Close')}>
            <X size={16} />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function DialogHost(): ReactNode {
  const dialogs = useUI((state) => state.dialogs)
  // Closing dialogs stay a moment longer while they fade and sink away.
  const [closing, setClosing] = useState<ReadonlySet<string | number>>(new Set())
  return (
    <>
      {dialogs.map((entry) => {
        const remove = (): void => {
          useUI.setState((state) => ({ dialogs: state.dialogs.filter((d) => d.id !== entry.id) }))
          setClosing((current) => {
            const next = new Set(current)
            next.delete(entry.id)
            return next
          })
        }
        const close = (): void => {
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return remove()
          setClosing((current) => (current.has(entry.id) ? current : new Set(current).add(entry.id)))
          setTimeout(remove, 170)
        }
        return (
          <div key={entry.id} className={closing.has(entry.id) ? 'dialog-slot closing' : 'dialog-slot'}>
            {entry.render(close)}
          </div>
        )
      })}
    </>
  )
}

export function confirmDialog(options: {
  title: string
  message: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  /** Confirming loses work: the other button is the one Enter presses. */
  cautious?: boolean
}): Promise<boolean> {
  return new Promise((resolve) => {
    openDialog((close) => {
      const finish = (value: boolean): void => {
        close()
        resolve(value)
      }
      return (
        <Dialog
          title={options.title}
          onClose={() => finish(false)}
          onSubmit={() => finish(!options.cautious)}
          footer={
            <>
              <button className="btn" data-autofocus={options.cautious || undefined} onClick={() => finish(false)}>
                {options.cancelLabel ?? t('Cancel')}
              </button>
              <button className={`btn ${options.danger ? 'danger' : 'primary'}`} data-autofocus={!options.cautious || undefined} onClick={() => finish(true)}>
                {options.confirmLabel ?? t('OK')}
              </button>
            </>
          }
        >
          <div style={{ color: 'var(--text-dim)', lineHeight: 1.6 }}>{options.message}</div>
        </Dialog>
      )
    })
  })
}

export function promptDialog(options: {
  title: string
  label?: string
  initial?: string
  confirmLabel?: string
  placeholder?: string
}): Promise<string | null> {
  return new Promise((resolve) => {
    openDialog((close) => <PromptBody options={options} done={(value) => (close(), resolve(value))} />)
  })
}

function PromptBody({
  options,
  done
}: {
  options: { title: string; label?: string; initial?: string; confirmLabel?: string; placeholder?: string }
  done: (value: string | null) => void
}): ReactNode {
  const [value, setValue] = useState(options.initial ?? '')
  const submit = (): void => {
    if (value.trim()) done(value.trim())
  }
  return (
    <Dialog
      title={options.title}
      onClose={() => done(null)}
      onSubmit={submit}
      footer={
        <>
          <button className="btn" onClick={() => done(null)}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={!value.trim()} onClick={submit}>
            {options.confirmLabel ?? t('OK')}
          </button>
        </>
      }
    >
      {options.label && <label className="form-label">{options.label}</label>}
      <input
        className="field"
        style={{ width: '100%' }}
        dir="auto"
        value={value}
        placeholder={options.placeholder}
        onChange={(event) => setValue(event.target.value)}
      />
    </Dialog>
  )
}

// ───────────────────────── Toasts ─────────────────────────

export function ToastHost(): ReactNode {
  const toasts = useUI((state) => state.toasts)
  return (
    <div className="toasts">
      {toasts.map((entry) => (
        <div key={entry.id} className={`toast ${entry.kind} ${entry.leaving ? 'leaving' : ''}`}>
          {entry.kind === 'success' ? <CheckCircle2 size={16} /> : entry.kind === 'error' ? <AlertCircle size={16} /> : <Info size={16} />}
          <span>{entry.message}</span>
          {entry.action && (
            <button
              className="toast-action"
              onClick={() => {
                entry.action!.run()
                dismissToast(entry.id)
              }}
            >
              {entry.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

// ───────────────────────── Small controls ─────────────────────────

/**
 * Content that slides closed and open instead of vanishing. It stays in the page while closed (so it can
 * animate), but cannot then be clicked or tabbed into.
 */
export function Collapse({ open, children, className = '' }: { open: boolean; children: ReactNode; className?: string }): ReactNode {
  return (
    <div className={`collapse ${open ? 'open' : 'closed'} ${className}`} aria-hidden={!open || undefined} {...(open ? {} : { inert: '' })}>
      <div className="collapse-inner">{children}</div>
    </div>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (value: boolean) => void; label?: string }): ReactNode {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />
}

export function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (value: T) => void
}): ReactNode {
  return (
    <div className="segmented">
      {options.map((option) => (
        <button key={option.value} type="button" title={option.title} className={option.value === value ? 'on' : ''} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** Text colours modelled on the palette used in typical study notes (black, dark red, dark green, blues…). */
export const TEXT_COLORS = [
  '#000000', '#434343', '#666666', '#999999', '#b7b7b7', '#cccccc', '#efefef', '#ffffff',
  '#990000', '#cc0000', '#e06666', '#b45f06', '#e69138', '#bf9000', '#f1c232', '#7f6000',
  '#274e13', '#38761d', '#6aa84f', '#0c343d', '#134f5c', '#45818e', '#1c4587', '#1155cc',
  '#3c78d8', '#5bb8f5', '#20124d', '#351c75', '#674ea7', '#4c1130', '#741b47', '#a64d79'
]

/** Paper colours for File → Page setup and the toolbar's page colour button (white is the "none" choice). */
export const PAGE_COLORS = ['#fbf7ee', '#f6efe0', '#f1e6cf', '#fff9db', '#f3f3f1', '#e9e9e6', '#eef5fb', '#eff7ee', '#f4f0fa', '#fdf0f4']

export const HIGHLIGHT_COLORS = ['#fff59d', '#ffe082', '#c5e1a5', '#a5d6a7', '#b3e5fc', '#bbdefb', '#e1bee7', '#f8bbd0', '#ffccbc', '#f3f3f3']

export function ColorGrid({
  colors,
  value,
  onPick,
  allowNone,
  noneLabel = t('None')
}: {
  colors: string[]
  value?: string | null
  /** custom is true while a colour is being chosen in the custom picker: apply it, but keep the menu open. */
  onPick: (color: string | null, custom?: boolean) => void
  allowNone?: boolean
  noneLabel?: string
}): ReactNode {
  return (
    <div>
      <div className="color-grid">
        {colors.map((color) => (
          <button
            key={color}
            type="button"
            title={color}
            className={`color-swatch ${value?.toLowerCase() === color ? 'selected' : ''}`}
            style={{ background: color }}
            onClick={() => onPick(color)}
          />
        ))}
      </div>
      <div className="row" style={{ padding: '2px 6px 6px', justifyContent: 'space-between' }}>
        {allowNone ? (
          <button type="button" className="btn small ghost" onClick={() => onPick(null)}>
            {noneLabel}
          </button>
        ) : (
          <span />
        )}
        <label className="row hint" style={{ gap: 6 }}>
          {t('Custom')}
          <input type="color" className="swatch-input" value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(event) => onPick(event.target.value, true)} />
        </label>
      </div>
    </div>
  )
}

/** Whether the window is in the middle of a cross-fade between colours or themes (state/settings.ts). */
function crossFading(): boolean {
  try {
    return document.documentElement.matches(':active-view-transition')
  } catch {
    return false
  }
}
