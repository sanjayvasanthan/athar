import { NodeSelection, Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

/** Pictures put into a note: chosen from a file, pasted, or dropped on the page. */

const PICTURE = /^image\/(png|jpe?g|gif|webp|svg\+xml|bmp)$/

/** Read a picture as a data URL. Large photos are scaled down so notes stay small and quick to save. */
export async function readImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  const image = new Image()
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = reject
    image.src = dataUrl
  })
  if (file.size < 450_000) return dataUrl
  const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.88)
}

/** Put a picture where the cursor is (or at `at`), leaving the cursor after it so that typing goes on below. */
export function insertPicture(view: EditorView, src: string, at?: number): void {
  const { tr, schema } = view.state
  if (at !== undefined) tr.setSelection(Selection.near(tr.doc.resolve(Math.min(at, tr.doc.content.size))))
  tr.replaceSelectionWith(schema.nodes.image.create({ src }))
  if (tr.selection instanceof NodeSelection) {
    const after = tr.selection.to
    if (!tr.doc.resolve(after).nodeAfter) tr.insert(after, schema.nodes.paragraph.create())
    tr.setSelection(Selection.near(tr.doc.resolve(after)))
  }
  view.dispatch(tr.scrollIntoView())
}

export const pictureFiles = (data: DataTransfer | null): File[] => Array.from(data?.files ?? []).filter((file) => PICTURE.test(file.type))

/**
 * The pictures being pasted, when they are what was copied. Word and spreadsheets also put a picture of copied text on
 * the clipboard, next to the text itself; then the text is what is wanted.
 */
export function pastedPictures(data: DataTransfer | null): File[] {
  const files = pictureFiles(data)
  if (!files.length || !data) return files
  if (data.getData('text/plain').trim()) return []
  const html = data.getData('text/html')
  const text = html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '') : ''
  return text.trim() ? [] : files
}

/** Pasted text may bring pictures of its own. Ones that point at the web are left out: Athar never fetches remote content. */
export const withoutRemoteImages = (html: string): string => html.replace(/<img\b(?![^>]*\ssrc\s*=\s*["']?data:image\/)[^>]*>/gi, '')
