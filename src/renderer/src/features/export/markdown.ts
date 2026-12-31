/** Convert a note (ProseMirror JSON) to Markdown. */

export interface PMJson {
  type: string
  attrs?: Record<string, unknown>
  content?: PMJson[]
  text?: string
  marks?: { type: string; attrs?: Record<string, unknown> }[]
}

interface Context {
  footnotes: string[]
}

const escapeText = (text: string): string => text.replace(/([\\`*_[\]<>])/g, '\\$1')

/** Text that merely looks like Markdown at the start of a line ("1. ", "# ", "- ") must not become a list or a heading. */
const escapeStart = (text: string): string => text.replace(/^([ \t]*)(#{1,6}(?=\s|$)|[-+](?=\s|$)|(?:-{3,}|={3,}|~{3,})(?=\s*$))/gm, '$1\\$2').replace(/^([ \t]*\d{1,9})([.)])(?=\s|$)/gm, '$1\\$2')

function inline(nodes: PMJson[] | undefined, context: Context): string {
  if (!nodes) return ''
  let out = ''
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      out += '  \n'
      continue
    }
    if (node.type === 'pageNumber') continue
    if (node.type === 'footnote') {
      context.footnotes.push(inline(node.content, context))
      out += `[^${context.footnotes.length}]`
      continue
    }
    if (node.type !== 'text' || !node.text) continue
    let text = escapeText(node.text)
    const marks = node.marks ?? []
    const has = (type: string): boolean => marks.some((mark) => mark.type === type)
    // Markdown emphasis markers must hug the text, so move outer spaces outside them.
    const lead = /^\s*/.exec(text)![0]
    const trail = /\s*$/.exec(text.slice(lead.length))![0]
    text = text.slice(lead.length, text.length - trail.length)
    if (text) {
      if (has('bold')) text = `**${text}**`
      if (has('italic')) text = `*${text}*`
      if (has('strike')) text = `~~${text}~~`
      if (has('underline')) text = `<u>${text}</u>`
      if (has('highlight')) text = `==${text}==`
      if (has('superscript')) text = `<sup>${text}</sup>`
      if (has('subscript')) text = `<sub>${text}</sub>`
      const link = marks.find((mark) => mark.type === 'link')
      if (link) text = `[${text}](${String(link.attrs?.href ?? '')})`
    }
    out += lead + text + trail
  }
  return out
}

function list(node: PMJson, context: Context, depth: number): string {
  const ordered = node.type === 'orderedList'
  let index = Number(node.attrs?.start ?? 1)
  const lines: string[] = []
  for (const item of node.content ?? []) {
    const marker = ordered ? `${index++}. ` : '- '
    const indent = '    '.repeat(depth)
    let first = true
    for (const child of item.content ?? []) {
      if (child.type === 'bulletList' || child.type === 'orderedList') {
        lines.push(list(child, context, depth + 1))
      } else {
        const text = block(child, context).trim()
        lines.push(`${indent}${first ? marker : ' '.repeat(marker.length)}${text.replace(/\n/g, `\n${indent}${' '.repeat(marker.length)}`)}`)
        first = false
      }
    }
  }
  return lines.join('\n')
}

const quote = (text: string): string =>
  text
    .split('\n')
    .map((line) => (line ? `> ${line}` : '>'))
    .join('\n')

function block(node: PMJson, context: Context): string {
  switch (node.type) {
    case 'paragraph':
    case 'ibArabic':
    case 'ibTranslation':
    case 'ibRef':
      return escapeStart(inline(node.content, context))
    case 'heading':
      return `${'#'.repeat(Number(node.attrs?.level ?? 1))} ${inline(node.content, context)}`
    case 'bulletList':
    case 'orderedList':
      return list(node, context, 0)
    case 'taskList':
      return (node.content ?? []).map((item) => `- [${item.attrs?.checked ? 'x' : ' '}] ${blocks(item.content, context).replace(/\n+/g, ' ')}`).join('\n')
    case 'tableOfContents':
      return ''
    case 'blockquote':
    case 'callout':
      return quote(blocks(node.content, context))
    case 'horizontalRule':
      return '---'
    case 'pageBreak':
      return '<div style="page-break-after: always"></div>'
    case 'image':
      return `![${String(node.attrs?.alt ?? 'image')}](${String(node.attrs?.src ?? '')})`
    case 'islamicBlock': {
      const [arabic, translation, reference] = (node.content ?? []).map((part) => inline(part.content, context).trim())
      return quote([arabic, translation, reference].filter(Boolean).join('\n\n'))
    }
    case 'table': {
      const rows = (node.content ?? []).map((row) => (row.content ?? []).map((cell) => blocks(cell.content, context).replace(/\n+/g, '<br>').replace(/\|/g, '\\|')))
      if (!rows.length) return ''
      const width = Math.max(...rows.map((row) => row.length))
      const line = (cells: string[]): string => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
      const headerIsReal = (node.content?.[0]?.content ?? []).some((cell) => cell.type === 'tableHeader')
      const header = headerIsReal ? rows[0] : Array.from({ length: width }, () => '')
      const body = headerIsReal ? rows.slice(1) : rows
      return [line(header), line(Array.from({ length: width }, () => '---')), ...body.map(line)].join('\n')
    }
    default:
      return node.content ? blocks(node.content, context) : ''
  }
}

function blocks(nodes: PMJson[] | undefined, context: Context): string {
  return (nodes ?? [])
    .map((node) => block(node, context))
    .filter((text) => text !== '')
    .join('\n\n')
}

export function toMarkdown(doc: PMJson, title?: string): string {
  const context: Context = { footnotes: [] }
  let body = blocks(doc.content, context)
  if (context.footnotes.length) {
    body += '\n\n' + context.footnotes.map((text, index) => `[^${index + 1}]: ${text}`).join('\n')
  }
  const startsWithHeading = doc.content?.[0]?.type === 'heading'
  return `${title && !startsWithHeading ? `# ${escapeText(title)}\n\n` : ''}${body}\n`
}
