interface JsonNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: JsonNode[]
}

const INLINE = new Set(['text', 'hardBreak', 'footnote', 'pageNumber'])

/**
 * A note's text without its formatting, worked out from its saved content. It matches what the open editor gives
 * (one line per block), so search and word counts agree however the note came to be: typed, restored from an
 * earlier version, or made from a template.
 */
export function notePlainText(content: unknown): string {
  let text = ''
  const walk = (node: JsonNode, top: boolean): void => {
    if (!top && !INLINE.has(node.type ?? '')) text += '\n'
    if (node.type === 'pageBreak') text += '\n'
    else if (node.type === 'hardBreak') text += '\n'
    else if (node.type === 'footnote') text += ` [${(node.content ?? []).map((child) => child.text ?? '').join('')}] `
    else if (node.type === 'pageNumber') text += node.attrs?.kind === 'total' ? '{pages}' : '{page}'
    else if (node.type === 'text') text += node.text ?? ''
    else for (const child of node.content ?? []) walk(child, false)
  }
  if (content && typeof content === 'object') {
    const root = content as JsonNode
    const first = root.content?.[0]
    walk(root, true)
    // The first block needs no line break before it.
    if (first && !INLINE.has(first.type ?? '') && text.startsWith('\n')) text = text.slice(1)
  }
  return text
}

export function countWords(text: string): number {
  const trimmed = text.trim()
  return trimmed ? trimmed.split(/\s+/).length : 0
}
