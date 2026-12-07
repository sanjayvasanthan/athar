// The Lesson notes template: a title block in a header shown on the first page only, a line under it that
// can be selected and deleted, a blank body, page numbers at the bottom right, and Calibri.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, failureCount, fileMenu, launch, outDir, passWelcome, shot, stubSaveDialog, textOutsidePages } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'lesson-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)

await page.click('.sidebar-head button[title^="New note from template"]')
await page.waitForSelector('.template-card')
await page.click('.template-card:has-text("Lesson notes")')
await page.fill('.dialog input[placeholder]', 'Uṣūl ath-Thalāthah — lesson 1')
await page.click('.dialog .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.waitForTimeout(1000)

const headers = () => page.locator('.note-pane:visible .hf-zone.header .hf-text').allInnerTexts()
const firstHeader = (await headers())[0] ?? ''
check('page 1 has the title block in its header', ['Book Title', 'Taught by Ustadh/Shaykh', 'Lecture Videos | PDF'].every((line) => firstHeader.includes(line)), firstHeader)
check('the header has a line under the title block', (await page.locator('.note-pane:visible .hf-zone.header').first().locator('hr').count()) === 1)
check('the body of the note is blank', ((await page.locator('.note-pane:visible .note-content').textContent()) ?? '').trim() === '')
const font = await page.locator('.note-pane:visible .note-content').evaluate((element) => getComputedStyle(element).fontFamily)
check('the template is in Calibri', font.includes('Athar Calibri'), font)

// The body starts below the header block on page 1, and at the normal margin on page 2.
const lines = Array.from({ length: 75 }, (_, index) => `Point ${index + 1} of the lesson, written to fill more than one page.`)
await page.locator('.note-pane:visible .note-content p').first().click()
for (const line of lines) {
  await page.keyboard.insertText(line)
  await page.keyboard.press('Enter')
}
await page.waitForTimeout(2000)
const layout = await page.evaluate(() => {
  const pane = [...document.querySelectorAll('.note-pane')].find((element) => element.getBoundingClientRect().width > 0)
  const sheets = [...pane.querySelectorAll('.page-sheet')].map((sheet) => sheet.getBoundingClientRect())
  const line = pane.querySelector('.hf-zone.header hr').getBoundingClientRect()
  const paragraphs = [...pane.querySelectorAll('.note-content > p')].map((element) => element.getBoundingClientRect())
  const firstOnPage2 = paragraphs.find((rect) => rect.top >= sheets[1].top)
  const scale = pane.querySelector('.page-stack').getBoundingClientRect().width / pane.querySelector('.page-stack').offsetWidth
  return {
    pages: sheets.length,
    bodyBelowLine: paragraphs[0].top - line.bottom,
    page2Top: firstOnPage2 ? (firstOnPage2.top - sheets[1].top) / scale : null,
    headersAfterFirst: [...pane.querySelectorAll('.hf-zone.header')].slice(1).map((zone) => zone.textContent.trim()).filter(Boolean).length,
    footers: [...pane.querySelectorAll('.hf-zone.footer .hf-text')].map((element) => element.textContent.trim())
  }
})
check('the note runs over several pages', layout.pages >= 2, String(layout.pages))
check('the text on page 1 starts below the header line', layout.bodyBelowLine > 0, JSON.stringify(layout))
check('the title block does not repeat on page 2', layout.headersAfterFirst === 0, JSON.stringify(layout))
check('page 2 starts at the normal one-inch margin', layout.page2Top !== null && Math.abs(layout.page2Top - 96) < 3, JSON.stringify(layout))
check('every page is numbered at the bottom right', JSON.stringify(layout.footers) === JSON.stringify(Array.from({ length: layout.pages }, (_, index) => String(index + 1))), JSON.stringify(layout.footers))
check('no text outside the pages', (await textOutsidePages(page)).outside === 0)

// The header line can be selected and deleted like any other line, and the caret can be put beside it.
await page.locator('.note-pane:visible .hf-zone.header').first().dblclick()
await page.waitForSelector('.hf-editor')
await page.waitForTimeout(800)
const line = page.locator('.hf-editor hr')
const lineBox = await line.boundingBox()
await page.mouse.click(lineBox.x + lineBox.width - 20, lineBox.y + lineBox.height / 2)
check('the caret can be put after the header line', await line.evaluate((element) => element.classList.contains('line-caret-after')))
await line.dblclick()
check('the header line can be selected', await line.evaluate((element) => element.classList.contains('ProseMirror-selectednode')))
await page.keyboard.press('Backspace')
check('…and deleted', (await page.locator('.hf-editor hr').count()) === 0)
await page.keyboard.press('Control+z')
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
check('undo brings it back', (await page.locator('.note-pane:visible .hf-zone.header').first().locator('hr').count()) === 1)

// The PDF has every page, with the header on page 1 only.
const pdfPath = join(outDir, 'lesson.pdf')
await stubSaveDialog(app, pdfPath)
await fileMenu(page, 'Download', 'PDF document')
await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes('Saved to')), null, { timeout: 90000 })
const pdfPages = (readFileSync(pdfPath, 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
check('the PDF has every page', pdfPages === layout.pages, `${pdfPages} / ${layout.pages}`)

check('no errors', errors.length === 0, errors.join(' | '))
await shot(page, '97-lesson-template')
await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
