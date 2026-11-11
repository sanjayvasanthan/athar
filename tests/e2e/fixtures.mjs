import { writeFileSync } from 'node:fs'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

/** Write a small text PDF ("book") with the given number of pages. */
export async function makeSamplePdf(path, pages = 12) {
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
  writeFileSync(path, await doc.save())
  return path
}
