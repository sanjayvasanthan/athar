import type { InkElement, InkPages } from '@shared/types'
import { useCallback, useMemo, useRef, useState } from 'react'

export type ActiveTool = 'pen' | 'pencil' | 'highlighter' | 'rubber' | 'eraser' | 'select' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'text'

export interface ToolStyle {
  color: string
  width: number
  opacity: number
}

export const DEFAULT_STYLES: Record<ActiveTool, ToolStyle> = {
  pen: { color: '#1a1a1a', width: 2.5, opacity: 1 },
  pencil: { color: '#4a4a4a', width: 1.6, opacity: 0.85 },
  highlighter: { color: '#ffe14d', width: 16, opacity: 0.4 },
  rubber: { color: '#000000', width: 14, opacity: 1 },
  eraser: { color: '#000000', width: 14, opacity: 1 },
  select: { color: '#000000', width: 2, opacity: 1 },
  rect: { color: '#cc0000', width: 2, opacity: 1 },
  ellipse: { color: '#cc0000', width: 2, opacity: 1 },
  line: { color: '#1155cc', width: 2, opacity: 1 },
  arrow: { color: '#1155cc', width: 2, opacity: 1 },
  text: { color: '#cc0000', width: 14, opacity: 1 }
}

const STYLE_KEY = 'athar.ink.styles'

function loadStyles(): Record<ActiveTool, ToolStyle> {
  try {
    const stored = JSON.parse(localStorage.getItem(STYLE_KEY) ?? '{}') as Partial<Record<ActiveTool, ToolStyle>>
    const merged = { ...DEFAULT_STYLES }
    for (const tool of Object.keys(DEFAULT_STYLES) as ActiveTool[]) merged[tool] = { ...DEFAULT_STYLES[tool], ...stored[tool] }
    return merged
  } catch {
    return { ...DEFAULT_STYLES }
  }
}

export interface InkSelection {
  page: number
  ids: string[]
}

export interface InkController {
  pages: InkPages
  tool: ActiveTool
  setTool: (tool: ActiveTool) => void
  styles: Record<ActiveTool, ToolStyle>
  style: ToolStyle
  setStyle: (patch: Partial<ToolStyle>) => void
  selection: InkSelection | null
  setSelection: (selection: InkSelection | null) => void
  /** Replace the elements of one page and record the change for undo. */
  commit: (page: number, elements: InkElement[]) => void
  /** Change several pages as one step (a highlight that runs over a page boundary). */
  commitPages: (changes: Map<number, InkElement[]>) => void
  /** Pages were added, removed or moved: carry the drawings, and the drawing history, over to the new page numbers. */
  reindex: (change: (pages: InkPages) => InkPages) => void
  /** When something was last drawn or changed, and when that was last undone. */
  lastChange: number
  lastUndo: number
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  deleteSelection: () => void
  fingerDraws: boolean
  setFingerDraws: (value: boolean) => void
  /** Load a different document's ink, clearing history. */
  reset: (pages: InkPages) => void
}

const HISTORY_LIMIT = 150

/**
 * State for one document's ink: the elements on every page, the active tool,
 * the selection and an undo/redo history of whole-document snapshots (cheap,
 * because unchanged pages are shared between snapshots).
 */
export function useInkController(initial: InkPages, onChange: (pages: InkPages) => void): InkController {
  const [pages, setPages] = useState<InkPages>(initial)
  const [tool, setTool] = useState<ActiveTool>('pen')
  const [styles, setStyles] = useState(loadStyles)
  const [selection, setSelection] = useState<InkSelection | null>(null)
  const [fingerDraws, setFingerDraws] = useState(true)
  const past = useRef<InkPages[]>([])
  const future = useRef<InkPages[]>([])
  const lastChange = useRef(0)
  const lastUndo = useRef(0)
  const [, bump] = useState(0)
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const apply = useCallback((next: InkPages, record: boolean) => {
    if (record) {
      past.current.push(pagesRef.current)
      if (past.current.length > HISTORY_LIMIT) past.current.shift()
      future.current = []
      lastChange.current = Date.now()
    }
    pagesRef.current = next
    setPages(next)
    onChangeRef.current(next)
    bump((n) => n + 1)
  }, [])

  const commit = useCallback(
    (page: number, elements: InkElement[]) => {
      const next = { ...pagesRef.current }
      if (elements.length) next[page] = elements
      else delete next[page]
      apply(next, true)
    },
    [apply]
  )

  const commitPages = useCallback(
    (changes: Map<number, InkElement[]>) => {
      const next = { ...pagesRef.current }
      for (const [page, elements] of changes) {
        if (elements.length) next[page] = elements
        else delete next[page]
      }
      apply(next, true)
    },
    [apply]
  )

  const reindex = useCallback(
    (change: (current: InkPages) => InkPages) => {
      past.current = past.current.map(change)
      future.current = future.current.map(change)
      setSelection(null)
      apply(change(pagesRef.current), false)
    },
    [apply]
  )

  const undo = useCallback(() => {
    const previous = past.current.pop()
    if (!previous) return
    future.current.push(pagesRef.current)
    lastUndo.current = Date.now()
    setSelection(null)
    apply(previous, false)
  }, [apply])

  const redo = useCallback(() => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(pagesRef.current)
    lastChange.current = Date.now()
    setSelection(null)
    apply(next, false)
  }, [apply])

  const setStyle = useCallback(
    (patch: Partial<ToolStyle>) => {
      setStyles((current) => {
        const next = { ...current, [tool]: { ...current[tool], ...patch } }
        try {
          localStorage.setItem(STYLE_KEY, JSON.stringify(next))
        } catch {
          // Preference only.
        }
        return next
      })
    },
    [tool]
  )

  const deleteSelection = useCallback(() => {
    if (!selection) return
    const remaining = (pagesRef.current[selection.page] ?? []).filter((element) => !selection.ids.includes(element.id))
    setSelection(null)
    commit(selection.page, remaining)
  }, [selection, commit])

  const changeTool = useCallback((next: ActiveTool) => {
    setTool(next)
    if (next !== 'select') setSelection(null)
  }, [])

  const reset = useCallback((next: InkPages) => {
    past.current = []
    future.current = []
    pagesRef.current = next
    setPages(next)
    setSelection(null)
  }, [])

  return useMemo(
    () => ({
      pages,
      tool,
      setTool: changeTool,
      styles,
      style: styles[tool],
      setStyle,
      selection,
      setSelection,
      commit,
      commitPages,
      reindex,
      lastChange: lastChange.current,
      lastUndo: lastUndo.current,
      undo,
      redo,
      canUndo: past.current.length > 0,
      canRedo: future.current.length > 0,
      deleteSelection,
      fingerDraws,
      setFingerDraws,
      reset
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pages, tool, styles, selection, fingerDraws, commit, commitPages, reindex, undo, redo, setStyle, deleteSelection, changeTool, reset, past.current.length, future.current.length]
  )
}
