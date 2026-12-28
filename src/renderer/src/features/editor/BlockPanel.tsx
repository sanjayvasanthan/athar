import type { Editor } from '@tiptap/core'
import type { ComponentFrame } from '@shared/types'
import { ChevronDown, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Dropdown, MenuList } from '../../components/ui'
import { useLeaveRef } from '../../components/motion'
import { useT } from '../../i18n'
import { openDialog, type MenuEntry } from '../../state/ui'
import { IslamicBlockDialog } from './dialogs'
import { calloutAround, islamicBlockAround } from './extensions/islamic'
import { blockArabicFont, useEditorTick } from './Toolbar'

/** The shaded box's ready-made colours; any other colour can be picked as well. */
export const CALLOUT_COLORS = ['#f3f3f3', '#eaf4fd', '#e9f5ea', '#fff8e1', '#fdecea', '#f3e9fb']

const FRAMES: (ComponentFrame | null)[] = [null, 'plain', 'bar', 'box']

/**
 * The options for the Qur'an / ḥadīth / scholar block or shaded box around the cursor: the same buttons
 * as the bar that used to sit above the page, stacked in a strip down the right-hand side. The strip
 * floats beside the page instead of narrowing it, so the page does not jump about as the cursor moves
 * in and out of a block.
 */
export function BlockPanel({ editor, onDocumentStyles }: { editor: Editor; onDocumentStyles: () => void }): ReactNode {
  useEditorTick(editor)
  const t = useT()
  const leave = useLeaveRef<HTMLElement>({ how: 'lift', duration: 160 })
  const islamic = islamicBlockAround(editor.state)
  const callout = calloutAround(editor.state)
  if (!editor.isEditable || (!islamic && !callout)) return null

  const chain = (): ReturnType<Editor['chain']> => editor.chain().focus()

  const editDetails = (): void => {
    if (!islamic) return
    const { node } = islamic
    const textFont = (node.child(0).firstChild?.marks.find((mark) => mark.type.name === 'textStyle')?.attrs.fontFamily as string | undefined) ?? ''
    openDialog((close) => (
      <IslamicBlockDialog
        kind={node.attrs.kind}
        arabicFont={blockArabicFont(editor, node.attrs.kind, textFont)}
        existing={{ arabic: node.child(0).textContent, translation: node.child(1).textContent, meta: node.attrs.meta ?? {} }}
        onClose={close}
        onSubmit={(content) => editor.chain().focus().updateIslamicBlock(content).run()}
      />
    ))
  }

  const frameMenu: MenuEntry[] = FRAMES.map((frame) => ({
    label: frame === null ? t('Use note default') : frame === 'plain' ? t('No frame') : frame === 'bar' ? t('Side bar') : t('Shaded box'),
    checked: (islamic?.node.attrs.frame ?? null) === frame,
    onSelect: () => chain().setIslamicFrame(frame).run()
  }))

  return (
    <aside
      ref={leave}
      className="block-panel"
      // The buttons act on the text without taking the cursor out of it (the colour picker still gets focus).
      onMouseDown={(event) => {
        if (!(event.target as HTMLElement).closest('input')) event.preventDefault()
      }}
    >
      {islamic && (
        <>
          <span className="tb-label">{islamic.node.attrs.kind === 'quran' ? t('Qur’an') : islamic.node.attrs.kind === 'hadith' ? t('Ḥadīth') : t('Scholar')}</span>
          <button className="icon-btn" onClick={editDetails}>
            <span className="label">{t('Edit details…')}</span>
          </button>
          <Dropdown
            align="end"
            trigger={({ onClick }) => (
              <button className="icon-btn" onClick={onClick}>
                <span className="label">{t('Frame')}</span>
                <ChevronDown size={11} />
              </button>
            )}
          >
            {(close) => <MenuList items={frameMenu} onDone={close} />}
          </Dropdown>
          <button className="icon-btn" title={t('Style every block of this kind in the note')} onClick={onDocumentStyles}>
            <span className="label">{t('Style all…')}</span>
          </button>
          <button className="icon-btn" title={t('Delete this block')} onClick={() => chain().deleteRange({ from: islamic.pos, to: islamic.pos + islamic.node.nodeSize }).run()}>
            <Trash2 size={15} />
          </button>
        </>
      )}
      {islamic && callout && <span className="bp-sep" />}
      {callout && (
        <>
          <span className="tb-label">{t('Box')}</span>
          <div className="bp-swatches">
            {CALLOUT_COLORS.map((color) => (
              <button key={color} className={`color-swatch ${callout.node.attrs.color === color ? 'selected' : ''}`} style={{ background: color }} data-color={color} title={t('Box colour')} onClick={() => editor.commands.setCalloutColor(color)} />
            ))}
          </div>
          <label className="bp-custom" title={t('Box colour')}>
            {t('Custom')}
            <input type="color" className="swatch-input" value={/^#[0-9a-f]{6}$/i.test(callout.node.attrs.color) ? callout.node.attrs.color : '#f3f3f3'} onChange={(event) => editor.commands.setCalloutColor(event.target.value)} />
          </label>
          <button className={`icon-btn ${callout.node.attrs.ruled ? 'active' : ''}`} title={t('A line above and below the box')} onClick={() => editor.commands.setCalloutRuled(!callout.node.attrs.ruled)}>
            <span className="label">{t('Lines above and below')}</span>
          </button>
          <button className="icon-btn" onClick={() => chain().lift('callout').run()}>
            <span className="label">{t('Remove box')}</span>
          </button>
        </>
      )}
    </aside>
  )
}
