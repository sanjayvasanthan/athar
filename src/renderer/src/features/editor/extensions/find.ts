import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { findAll } from '@shared/text'
import { glideTo } from '../glide'

/** Once the match is selected, glide the note to it (instead of jumping there). */
function glideAfter(view: EditorView, pos: number): void {
  requestAnimationFrame(() => glideTo(view, pos))
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    find: {
      setFindQuery: (query: string) => ReturnType
      findStep: (direction: 1 | -1) => ReturnType
      /** Replace the highlighted match and move to the next one. */
      replaceCurrent: (text: string) => ReturnType
      replaceAll: (text: string) => ReturnType
    }
  }
}

export interface FindState {
  query: string
  hits: { from: number; to: number }[]
  current: number
  decorations: DecorationSet
}

export const findKey = new PluginKey<FindState>('athar-find')

const HOLE = '￼'

/**
 * Text of a textblock laid out so that character i sits at document position
 * blockPos + 1 + i. Non-text inline nodes are padded with a placeholder that
 * never matches, which keeps offsets and positions aligned.
 */
function alignedText(block: PMNode): string {
  let text = ''
  block.forEach((child) => {
    if (child.isText) text += child.text
    else if (child.isLeaf) text += HOLE.repeat(child.nodeSize)
    else text += HOLE + alignedText(child).padEnd(child.content.size, HOLE) + HOLE
  })
  return text
}

function search(doc: PMNode, query: string): { from: number; to: number }[] {
  const hits: { from: number; to: number }[] = []
  if (query.trim().length < 1) return hits
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    const text = alignedText(node)
    for (const hit of findAll(text, query, 2000)) hits.push({ from: pos + 1 + hit.start, to: pos + 1 + hit.end })
    return false
  })
  return hits
}

function decorate(doc: PMNode, hits: FindState['hits'], current: number): DecorationSet {
  return DecorationSet.create(
    doc,
    hits.map((hit, index) => Decoration.inline(hit.from, hit.to, { class: index === current ? 'find-hit current' : 'find-hit' }))
  )
}

/** Find-in-note with diacritic-insensitive matching for both Arabic and transliterated Latin text. */
export const Find = Extension.create({
  name: 'find',

  addCommands() {
    return {
      setFindQuery:
        (query) =>
        ({ tr, dispatch, state, view }) => {
          if (dispatch) {
            const hits = search(state.doc, query)
            // Start from the first match at or after the cursor.
            const after = hits.findIndex((hit) => hit.from >= state.selection.from)
            const current = hits.length ? (after >= 0 ? after : 0) : -1
            tr.setMeta(findKey, { query, hits, current })
            tr.setMeta('addToHistory', false)
            if (current >= 0) {
              tr.setSelection(TextSelection.create(tr.doc, hits[current].from, hits[current].to))
              glideAfter(view, hits[current].from)
            }
            dispatch(tr)
          }
          return true
        },
      findStep:
        (direction) =>
        ({ tr, dispatch, state, view }) => {
          const value = findKey.getState(state)
          if (!value || !value.hits.length) return false
          if (dispatch) {
            const current = (value.current + direction + value.hits.length) % value.hits.length
            tr.setMeta(findKey, { query: value.query, hits: value.hits, current })
            tr.setMeta('addToHistory', false)
            tr.setSelection(TextSelection.create(tr.doc, value.hits[current].from, value.hits[current].to))
            glideAfter(view, value.hits[current].from)
            dispatch(tr)
          }
          return true
        },
      replaceCurrent:
        (text) =>
        ({ state, tr, dispatch, view }) => {
          const value = findKey.getState(state)
          if (!value || value.current < 0 || !value.hits[value.current]) return false
          if (dispatch) {
            const hit = value.hits[value.current]
            const marks = state.doc.resolve(hit.from).marksAcross(state.doc.resolve(hit.to)) ?? undefined
            tr.replaceWith(hit.from, hit.to, text ? state.schema.text(text, marks) : [])
            const hits = search(tr.doc, value.query)
            const next = hits.findIndex((candidate) => candidate.from >= hit.from + text.length)
            const current = hits.length ? (next >= 0 ? next : 0) : -1
            tr.setMeta(findKey, { query: value.query, hits, current })
            if (current >= 0) {
              tr.setSelection(TextSelection.create(tr.doc, hits[current].from, hits[current].to))
              glideAfter(view, hits[current].from)
            }
            dispatch(tr)
          }
          return true
        },
      replaceAll:
        (text) =>
        ({ state, tr, dispatch }) => {
          const value = findKey.getState(state)
          if (!value || !value.hits.length) return false
          if (dispatch) {
            for (const hit of [...value.hits].reverse()) {
              const marks = state.doc.resolve(hit.from).marksAcross(state.doc.resolve(hit.to)) ?? undefined
              tr.replaceWith(hit.from, hit.to, text ? state.schema.text(text, marks) : [])
            }
            tr.setMeta(findKey, { query: value.query, hits: search(tr.doc, value.query), current: -1 })
            dispatch(tr)
          }
          return true
        }
    }
  },

  addProseMirrorPlugins() {

    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => ({ query: '', hits: [], current: -1, decorations: DecorationSet.empty }),
          apply(tr, value) {
            const meta = tr.getMeta(findKey) as Omit<FindState, 'decorations'> | undefined
            if (meta) return { ...meta, decorations: decorate(tr.doc, meta.hits, meta.current) }
            if (tr.docChanged && value.query) {
              const hits = search(tr.doc, value.query)
              const current = Math.min(value.current, hits.length - 1)
              return { query: value.query, hits, current, decorations: decorate(tr.doc, hits, current) }
            }
            return value
          }
        },
        props: {
          decorations(state) {
            return findKey.getState(state)?.decorations
          }
        }
      })
    ]
  }
})
