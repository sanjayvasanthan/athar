import { Extension } from '@tiptap/core'
import { Table, TableView } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import type { Node as PMNode } from '@tiptap/pm/model'
import { TextSelection, type EditorState } from '@tiptap/pm/state'

/**
 * Tables, modelled on Google Docs: a grid picker, a right-click menu, merged
 * cells, draggable column widths, and table properties (borders, cell
 * colours, vertical alignment, padding, alignment). A borderless table doubles
 * as a column layout.
 */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    atharTables: {
      /** Insert a table as a top-level block: never inside a list item, where it would be indented. */
      insertTableBlock: (rows: number, cols: number, options?: { borderless?: boolean; header?: boolean }) => ReturnType
      setTableAttributes: (attrs: Record<string, unknown>) => ReturnType
      setCellsAttribute: (name: string, value: unknown) => ReturnType
      /** Give every column the same width. */
      distributeColumns: () => ReturnType
      /** Sort the rows below any header row by the text in one column. */
      sortTable: (column: number, direction: 'asc' | 'desc') => ReturnType
    }
  }
}

const cellAttributes = {
  background: {
    default: null,
    parseHTML: (element: HTMLElement) => element.getAttribute('data-background') || element.style.backgroundColor || null,
    renderHTML: (attrs: Record<string, unknown>) => (attrs.background ? { 'data-background': attrs.background, style: `background-color: ${attrs.background}` } : {})
  },
  verticalAlign: {
    default: null,
    parseHTML: (element: HTMLElement) => element.getAttribute('data-valign') || element.style.verticalAlign || null,
    renderHTML: (attrs: Record<string, unknown>) => (attrs.verticalAlign ? { 'data-valign': attrs.verticalAlign, style: `vertical-align: ${attrs.verticalAlign}` } : {})
  }
}

export const AtharTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellAttributes }
  }
})

export const AtharTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellAttributes }
  }
})

/** Applies the table's own attributes (borders, alignment, padding) to the DOM, which the stock view does not. */
class AtharTableView extends TableView {
  constructor(node: PMNode, cellMinWidth: number) {
    super(node, cellMinWidth)
    this.applyAttributes(node)
  }

  update(node: PMNode): boolean {
    if (!super.update(node)) return false
    this.applyAttributes(node)
    return true
  }

  private applyAttributes(node: PMNode): void {
    const table = this.table
    const { borderless, borderColor, borderWidth, cellPadding, align } = node.attrs
    table.toggleAttribute('data-borderless', !!borderless)
    if (align) table.setAttribute('data-align', align)
    else table.removeAttribute('data-align')
    table.style.setProperty('--tb-color', borderColor || '')
    table.style.setProperty('--tb-width', borderWidth != null ? `${borderWidth}pt` : '')
    table.style.setProperty('--tb-pad', cellPadding != null ? `${cellPadding}pt` : '')
  }
}

export const AtharTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      borderless: {
        default: false,
        parseHTML: (element) => element.hasAttribute('data-borderless'),
        renderHTML: (attrs) => (attrs.borderless ? { 'data-borderless': '' } : {})
      },
      borderColor: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-border-color'),
        renderHTML: (attrs) => (attrs.borderColor ? { 'data-border-color': attrs.borderColor } : {})
      },
      borderWidth: {
        default: null,
        parseHTML: (element) => (element.getAttribute('data-border-width') ? Number(element.getAttribute('data-border-width')) : null),
        renderHTML: (attrs) => (attrs.borderWidth != null ? { 'data-border-width': attrs.borderWidth } : {})
      },
      cellPadding: {
        default: null,
        parseHTML: (element) => (element.getAttribute('data-cell-padding') ? Number(element.getAttribute('data-cell-padding')) : null),
        renderHTML: (attrs) => (attrs.cellPadding != null ? { 'data-cell-padding': attrs.cellPadding } : {})
      },
      align: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-align'),
        renderHTML: (attrs) => (attrs.align ? { 'data-align': attrs.align } : {})
      },
      // Exposed as CSS variables so cells pick the values up (see editor.css).
      tableVars: {
        default: null,
        parseHTML: () => null,
        renderHTML: (attrs) => {
          const vars: string[] = []
          if (attrs.borderColor) vars.push(`--tb-color: ${attrs.borderColor}`)
          if (attrs.borderWidth != null) vars.push(`--tb-width: ${attrs.borderWidth}pt`)
          if (attrs.cellPadding != null) vars.push(`--tb-pad: ${attrs.cellPadding}pt`)
          return vars.length ? { style: vars.join('; ') } : {}
        }
      }
    }
  }
}).configure({ resizable: true, cellMinWidth: 30, lastColumnResizable: false, View: AtharTableView })

function tableAround(state: EditorState): { pos: number; node: PMNode } | null {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'table') return { pos: $from.before(depth), node }
  }
  return null
}

const cellText = (row: PMNode, column: number): string => {
  let index = 0
  let text = ''
  row.forEach((cell) => {
    const span = Number(cell.attrs.colspan) || 1
    if (column >= index && column < index + span) text = cell.textContent
    index += span
  })
  return text
}

export const TableCommands = Extension.create({
  name: 'atharTables',

  addCommands() {
    return {
      insertTableBlock:
        (rows, cols, options = {}) =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection
          // Find the outermost list (or other wrapper) the cursor is in and insert after it.
          let depth = $from.depth
          for (let d = 1; d <= $from.depth; d++) {
            const name = $from.node(d).type.name
            if (name === 'bulletList' || name === 'orderedList' || name === 'taskList' || name === 'islamicBlock') {
              depth = d
              break
            }
          }
          const nested = depth < $from.depth || ['bulletList', 'orderedList', 'taskList', 'islamicBlock'].includes($from.node(depth)?.type.name)
          const header = options.header ?? false
          const { table, tableRow, tableCell, tableHeader, paragraph } = state.schema.nodes
          const makeRow = (isHeader: boolean): PMNode => tableRow.create(null, Array.from({ length: cols }, () => (isHeader ? tableHeader : tableCell).createAndFill()!))
          const node = table.create({ borderless: options.borderless ?? false }, Array.from({ length: rows }, (_, index) => makeRow(header && index === 0)))
          if (!dispatch) return true
          let insertAt: number
          const parent = $from.parent
          if (nested) {
            insertAt = $from.after(depth)
          } else if (parent.type.name === 'paragraph' && parent.content.size === 0 && $from.depth === 1) {
            // An empty top-level paragraph is replaced by the table.
            insertAt = $from.before()
            tr.delete($from.before(), $from.after())
          } else {
            insertAt = $from.depth === 0 ? $from.pos : $from.after(1)
          }
          tr.insert(insertAt, node)
          // Always leave a paragraph after the table so writing can continue below it.
          const after = insertAt + node.nodeSize
          if (!tr.doc.nodeAt(after) || tr.doc.nodeAt(after)?.type.name === 'table') tr.insert(after, paragraph.create())
          tr.setSelection(TextSelection.near(tr.doc.resolve(insertAt + 3)))
          dispatch(tr.scrollIntoView())
          return true
        },
      setTableAttributes:
        (attrs) =>
        ({ state, tr, dispatch }) => {
          const around = tableAround(state)
          if (!around) return false
          if (dispatch) dispatch(tr.setNodeMarkup(around.pos, undefined, { ...around.node.attrs, ...attrs }))
          return true
        },
      setCellsAttribute:
        (name, value) =>
        ({ commands }) =>
          commands.setCellAttribute(name, value),
      distributeColumns:
        () =>
        ({ state, tr, dispatch }) => {
          const around = tableAround(state)
          if (!around) return false
          around.node.descendants((node, offset) => {
            if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
              tr.setNodeMarkup(around.pos + 1 + offset, undefined, { ...node.attrs, colwidth: null })
              return false
            }
            return true
          })
          if (dispatch) dispatch(tr)
          return true
        },
      sortTable:
        (column, direction) =>
        ({ state, tr, dispatch }) => {
          const around = tableAround(state)
          if (!around) return false
          const rows: PMNode[] = []
          around.node.forEach((row) => rows.push(row))
          const headerRows = rows.findIndex((row) => {
            let allHeader = true
            row.forEach((cell) => {
              if (cell.type.name !== 'tableHeader') allHeader = false
            })
            return !allHeader
          })
          const fixed = headerRows < 0 ? rows.length : headerRows
          const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
          const body = rows.slice(fixed).sort((a, b) => collator.compare(cellText(a, column), cellText(b, column)) * (direction === 'asc' ? 1 : -1))
          const sorted = around.node.type.create(around.node.attrs, [...rows.slice(0, fixed), ...body])
          if (dispatch) {
            tr.replaceWith(around.pos, around.pos + around.node.nodeSize, sorted)
            dispatch(tr)
          }
          return true
        }
    }
  }
})

/** Column index (0-based) of the cell containing the selection. */
export function currentColumn(state: EditorState): number {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth)
    if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') {
      const row = $from.node(depth - 1)
      let column = 0
      for (let i = 0; i < $from.index(depth - 1); i++) column += Number(row.child(i).attrs.colspan) || 1
      return column
    }
  }
  return 0
}

export { AtharTableCell as TableCell, AtharTableHeader as TableHeader }
