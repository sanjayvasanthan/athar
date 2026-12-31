import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib'

/**
 * Write a small text PDF ("book") with the given number of pages. With links, page 1 ends with a
 * link to a website and one to page 5.
 */
export async function makeSamplePdf(path, pages = 12, { links = false } = {}) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.TimesRoman)
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold)
  for (let number = 1; number <= pages; number++) {
    const page = doc.addPage([595, 842])
    page.drawText(`Chapter ${number}: The Book of Knowledge`, { x: 72, y: 760, size: 20, font: bold, color: rgb(0.1, 0.1, 0.1) })
    for (let line = 0; line < 24; line++) {
      page.drawText(`Sample page ${number}, line ${line + 1}. Knowledge precedes speech and action; seek it with sincerity.`, { x: 72, y: 720 - line * 24, size: 12, font })
    }
    page.drawText(`${number}`, { x: 290, y: 40, size: 11, font })
  }
  if (links) {
    const first = doc.getPage(0)
    first.drawText('Lesson recording', { x: 72, y: 110, size: 12, font, color: rgb(0.07, 0.33, 0.8) })
    first.drawText('Go to chapter 5', { x: 300, y: 110, size: 12, font, color: rgb(0.07, 0.33, 0.8) })
    const web = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [70, 106, 170, 124], Border: [0, 0, 0], A: { S: 'URI', URI: PDFString.of('https://example.com/lesson-1') } })
    const jump = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [298, 106, 390, 124], Border: [0, 0, 0], Dest: [doc.getPage(4).ref, PDFName.of('XYZ'), null, null, null] })
    first.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(web), doc.context.register(jump)]))
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, await doc.save())
  return path
}
