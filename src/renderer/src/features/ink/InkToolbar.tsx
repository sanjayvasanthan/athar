import { ArrowUpRight, Circle, Eraser, Hand, Highlighter, Minus, MousePointer2, PenLine, Pencil, Redo2, Square, Trash2, Type, Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { ColorGrid, Dropdown } from '../../components/ui'
import type { ActiveTool, InkController } from './controller'
import { t } from '../../i18n'

const INK_COLORS = [
  '#1a1a1a', '#4a4a4a', '#8a8a8a', '#ffffff', '#cc0000', '#e06666', '#e69138', '#f1c232',
  '#38761d', '#6aa84f', '#134f5c', '#1155cc', '#3c78d8', '#5bb8f5', '#674ea7', '#a64d79',
  '#ffe14d', '#b6f08a', '#8fe3ff', '#ffb3d1', '#ffc48a', '#d7b8ff', '#990000', '#274e13'
]

const TOOLS: { tool: ActiveTool; label: string; icon: ReactNode }[] = [
  { tool: 'select', label: 'Select, move and resize', icon: <MousePointer2 size={16} /> },
  { tool: 'pen', label: 'Pen', icon: <PenLine size={16} /> },
  { tool: 'pencil', label: 'Pencil', icon: <Pencil size={16} /> },
  { tool: 'highlighter', label: 'Highlighter', icon: <Highlighter size={16} /> },
  { tool: 'rubber', label: 'Eraser (rubs out only what you go over)', icon: <Eraser size={16} /> },
  { tool: 'eraser', label: 'Stroke eraser (removes whole marks)', icon: <StrokeEraserIcon /> },
  { tool: 'line', label: 'Line (hold Shift to snap)', icon: <Minus size={16} /> },
  { tool: 'arrow', label: 'Arrow (hold Shift to snap)', icon: <ArrowUpRight size={16} /> },
  { tool: 'rect', label: 'Rectangle (hold Shift for a square)', icon: <Square size={16} /> },
  { tool: 'ellipse', label: 'Ellipse (hold Shift for a circle)', icon: <Circle size={16} /> }
]

/** A whole squiggle with a small eraser on it: the eraser that takes away a whole mark at once. */
function StrokeEraserIcon(): ReactNode {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12.5c1.4-6.5 3.6-6.5 4.6-2.6S9.6 13.6 11.2 8.6 13.8 2.6 16 4" />
      <g transform="translate(9.2 9.2) scale(0.66)" strokeWidth={3}>
        <path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" />
        <path d="m5.082 11.09 8.828 8.828" />
      </g>
    </svg>
  )
}

interface InkToolbarProps {
  ctl: InkController
  /** Offer the text-box tool (PDF annotation). */
  withText?: boolean
}

/** Tool, colour, thickness and opacity controls shared by notes and the PDF reader. */
export function InkToolbar({ ctl, withText }: InkToolbarProps): ReactNode {
  const tools = withText ? [...TOOLS, { tool: 'text' as const, label: 'Text note', icon: <Type size={16} /> }] : TOOLS
  const { tool, style } = ctl
  const erases = tool === 'eraser' || tool === 'rubber'
  const showsColor = !erases && tool !== 'select'
  const widthRange = tool === 'highlighter' ? [6, 40] : erases ? [6, 60] : tool === 'text' ? [9, 36] : [0.5, 12]
  const hasOpacity = tool === 'pen' || tool === 'pencil' || tool === 'highlighter' || tool === 'rect' || tool === 'ellipse' || tool === 'line' || tool === 'arrow'

  return (
    <>
      {tools.map((entry) => (
        <button key={entry.tool} className={`icon-btn ${tool === entry.tool ? 'active' : ''}`} title={t(entry.label)} onClick={() => ctl.setTool(entry.tool)}>
          {entry.icon}
        </button>
      ))}
      <span className="tb-sep" />
      {showsColor && (
        <Dropdown
          trigger={({ onClick }) => (
            <button className="icon-btn" title={t('Colour')} onClick={onClick}>
              <span className="ink-color-dot" style={{ background: style.color }} />
            </button>
          )}
        >
          {(close) => (
            <ColorGrid
              colors={INK_COLORS}
              value={style.color}
              onPick={(color, custom) => {
                if (color) ctl.setStyle({ color })
                if (!custom) close()
              }}
            />
          )}
        </Dropdown>
      )}
      {tool !== 'select' && (
        <label className="tb-slider" title={tool === 'text' ? t('Text size') : erases ? t('Eraser size') : t('Thickness')}>
          <span className="hint">{tool === 'text' ? t('Size') : t('Width')}</span>
          <input type="range" min={widthRange[0]} max={widthRange[1]} step={tool === 'pen' || tool === 'pencil' ? 0.1 : 0.5} value={style.width} onChange={(event) => ctl.setStyle({ width: Number(event.target.value) })} />
          <span className="tb-value">{style.width.toFixed(style.width < 10 ? 1 : 0)}</span>
        </label>
      )}
      {hasOpacity && (
        <label className="tb-slider" title={t('Opacity')}>
          <span className="hint">{t('Opacity')}</span>
          <input type="range" min={0.1} max={1} step={0.05} value={style.opacity} onChange={(event) => ctl.setStyle({ opacity: Number(event.target.value) })} />
          <span className="tb-value">{Math.round(style.opacity * 100)}%</span>
        </label>
      )}
      <span className="tb-sep" />
      <button className="icon-btn" title={t('Undo drawing (Ctrl+Z)')} disabled={!ctl.canUndo} onClick={ctl.undo}>
        <Undo2 size={16} />
      </button>
      <button className="icon-btn" title={t('Redo drawing (Ctrl+Y)')} disabled={!ctl.canRedo} onClick={ctl.redo}>
        <Redo2 size={16} />
      </button>
      <button className="icon-btn" title={t('Delete selection (Delete)')} disabled={!ctl.selection} onClick={ctl.deleteSelection}>
        <Trash2 size={16} />
      </button>
      <button className={`icon-btn ${ctl.fingerDraws ? 'active' : ''}`} title={ctl.fingerDraws ? t('Touch draws — click so that touch scrolls instead (stylus still draws)') : t('Touch scrolls — click so that touch draws')} onClick={() => ctl.setFingerDraws(!ctl.fingerDraws)}>
        <Hand size={16} />
      </button>
    </>
  )
}
