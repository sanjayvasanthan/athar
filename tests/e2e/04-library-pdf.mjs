import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { makeSamplePdf } from './fixtures.mjs'
import { check, failureCount, launch, outDir, passWelcome, shot, stubOpenDialog, stubSaveDialog } from './harness.mjs'

const samplePdf = await makeSamplePdf(join(outDir, 'books-04', 'sample-book.pdf'), 12, { links: true })
const originalBytes = readFileSync(samplePdf)
let { app, page, dataDir } = await launch()
await passWelcome(page)

const rowNames = () => page.locator('.sidebar .tree-row .name').allTextContents()
const row = (name) => page.locator('.sidebar .tree-row', { hasText: name }).first()
const renameTo = async (name) => {
  await page.waitForSelector('.tree-row input.rename')
  await page.fill('.tree-row input.rename', name)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.tree-row input.rename', { state: 'detached' })
}

// ── Folders, nested folders, notes ──
await page.click('.sidebar-head button[title^="New folder"]')
await renameTo('ʿAqīdah')
await row('ʿAqīdah').click() // select (and expand) it
await page.click('.sidebar-head button[title^="New folder"]')
await renameTo('Kitāb at-Tawḥīd')
await row('Kitāb at-Tawḥīd').click()
await page.click('.sidebar-head button[title^="New note (Ctrl+N)"]')
await renameTo('Lesson 1')
await page.waitForSelector('.note-content')
await page.locator('.note-content').click()
await page.keyboard.type('Tawḥīd is the right of Allāh upon His servants.')
check('nested structure created', JSON.stringify(await rowNames()) === JSON.stringify(['ʿAqīdah', 'Kitāb at-Tawḥīd', 'Lesson 1']), JSON.stringify(await rowNames()))
const indents = await page.locator('.sidebar .tree-row').evaluateAll((rows) => rows.map((element) => parseInt(element.style.paddingInlineStart)))
check('nesting is shown by indentation', indents[0] < indents[1] && indents[1] < indents[2], indents.join(','))

// ── Import a PDF into the nested folder ──
await row('Kitāb at-Tawḥīd').click() // collapses
await row('Kitāb at-Tawḥīd').click() // expands again, selected
await stubOpenDialog(app, [samplePdf])
await page.click('.sidebar-head button[title^="Import PDF"]')
await page.waitForSelector('.pdf-page canvas', { timeout: 30000 })
check('PDF imported next to the note', (await rowNames()).includes('sample-book'))
check('page count shown', (await page.locator('.pdf-pane .toolbar .hint').first().textContent()) === 'of 12')
const zoomShown = await page.locator('.pdf-pane .toolbar').evaluate((bar) => bar.innerText.match(/\d+%/)?.[0])
check('a new book opens at 136%', zoomShown === '136%', zoomShown)

// ── Links in the book ──
await app.evaluate(({ shell }) => {
  globalThis.openedLinks = []
  shell.openExternal = async (url) => void globalThis.openedLinks.push(url)
})
await page.waitForSelector('.pdf-page[data-page="1"] .pdf-link', { timeout: 10000 })
const webLink = page.locator('.pdf-page[data-page="1"] .pdf-link[title="https://example.com/lesson-1"]')
await webLink.scrollIntoViewIfNeeded()
check('links in the book show where they go', (await webLink.count()) === 1)
await webLink.click()
await page.waitForTimeout(300)
check('a web link opens in the browser', JSON.stringify(await app.evaluate(() => globalThis.openedLinks)) === '["https://example.com/lesson-1"]')
await page.locator('.pdf-page[data-page="1"] .pdf-link:not([title])').click()
await page.waitForTimeout(800)
check('a link to another page goes there', (await page.locator('.pdf-pane input[title="Go to page"]').inputValue()) === '5', await page.locator('.pdf-pane input[title="Go to page"]').inputValue())
const stored = join(dataDir, 'Library', 'pdfs')
await page.waitForTimeout(1500)
await shot(page, '30-pdf-open')

// ── Navigation, zoom, bookmarks ──
const pageInput = page.locator('.pdf-pane input[title="Go to page"]')
await pageInput.fill('5')
await pageInput.press('Enter')
await page.waitForTimeout(800)
check('jumped to page 5', (await pageInput.inputValue()) === '5')
await page.click('.pdf-pane button[title^="Bookmark this page"]')
await page.click('.pdf-pane button[title="Fit whole page"]')
await page.waitForTimeout(600)
const fits = await page.evaluate(() => {
  const scroll = document.querySelector('.pdf-scroll').getBoundingClientRect()
  const sheet = document.querySelector('.pdf-page[data-page="5"]')?.getBoundingClientRect()
  return sheet ? sheet.height <= scroll.height : false
})
check('fit-page shows a whole page', fits)
await page.click('.pdf-pane button[title="Fit to width"]')
await page.waitForTimeout(600)

// ── Search inside the PDF ──
await page.click('.pdf-pane button[title^="Search in this book"]')
await page.fill('.pdf-pane .find-bar input', 'sample page 7')
const found = await page
  .waitForFunction(() => /of 24/.test(document.querySelector('.pdf-pane .find-bar .count')?.textContent ?? ''), null, { timeout: 30000 })
  .then(() => true, () => false)
check('in-book search finds every match', found, await page.locator('.pdf-pane .find-bar .count').textContent())
await page.waitForTimeout(700)
check('search jumps to the matching page', (await pageInput.inputValue()) === '7', await pageInput.inputValue())
await shot(page, '31-pdf-search')
await page.keyboard.press('Escape')

// ── Text selection → highlight ──
await pageInput.fill('2')
await pageInput.press('Enter')
await page.waitForTimeout(900)
const line = page.locator('.pdf-page[data-page="2"] .textLayer span', { hasText: 'line 3.' }).first()
const box = await line.boundingBox()
await page.mouse.move(box.x + 4, box.y + box.height / 2)
await page.mouse.down()
await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2, { steps: 8 })
await page.mouse.up()
await page.waitForSelector('.pdf-selection-menu', { timeout: 5000 })
check('the text layer has its end block, which keeps a dragged selection steady', (await page.locator('.pdf-page[data-page="2"] .textLayer .endOfContent').count()) === 1)
// Right-clicking the selection shows the Copy menu, with the highlight bar out of the way.
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' })
await page.waitForSelector('.menu-item', { timeout: 5000 })
// (A copy of it may still be fading away; the bar itself must be gone.)
check('right-click puts the highlight bar away', (await page.locator('.pdf-selection-menu:not([data-leaving])').count()) === 0)
await page.locator('.menu-item', { hasText: 'Copy' }).click()
await page.waitForTimeout(300)
const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
check('Copy from the right-click menu copies the selected text', copied.includes('line 3.'), copied)
// Select again for the highlight (pressing on text that is still selected would drag it instead).
await page.evaluate(() => getSelection().removeAllRanges())
await page.mouse.move(box.x + 4, box.y + box.height / 2)
await page.mouse.down()
await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2, { steps: 8 })
await page.mouse.up()
await page.waitForSelector('.pdf-selection-menu', { timeout: 5000 })
await page.click('.pdf-selection-menu .color-swatch >> nth=0')
await page.waitForTimeout(300)
check('highlight added from a text selection', (await page.locator('.pdf-page[data-page="2"] .ink-layer rect').count()) >= 1)

// ── Freehand annotation, shapes, text note ──
await page.click('.pdf-pane button[title^="Annotate"]')
const sheet = await page.locator('.pdf-page[data-page="2"]').boundingBox()
const draw = async (points) => {
  await page.mouse.move(points[0][0], points[0][1])
  await page.mouse.down()
  for (const [x, y] of points.slice(1)) await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(150)
}
await draw([
  [sheet.x + 120, sheet.y + 300],
  [sheet.x + 220, sheet.y + 340],
  [sheet.x + 320, sheet.y + 300]
])
await page.click('.pdf-pane button[title^="Arrow"]')
await draw([
  [sheet.x + 150, sheet.y + 400],
  [sheet.x + 330, sheet.y + 440]
])
await page.click('.pdf-pane button[title^="Rectangle"]')
await draw([
  [sheet.x + 100, sheet.y + 470],
  [sheet.x + 300, sheet.y + 540]
])
await page.click('.pdf-pane button[title="Text note"]')
await page.mouse.click(sheet.x + 360, sheet.y + 480)
await page.waitForSelector('textarea.ink-text-edit')
await page.keyboard.insertText('A note — قال الشيخ رحمه الله')
await page.click('.pdf-pane button[title^="Select"]') // blurs and commits the text note
await page.waitForTimeout(400)
const counts = await page.evaluate(() => {
  const layer = document.querySelector('.pdf-page[data-page="2"] .ink-layer')
  return {
    paths: layer.querySelectorAll('svg > path').length,
    arrows: layer.querySelectorAll('svg > g > line').length,
    boxes: layer.querySelectorAll('svg > rect[fill="none"]').length,
    texts: layer.querySelectorAll('.ink-text').length
  }
})
check('pen stroke, arrow, rectangle and text note drawn', counts.paths === 1 && counts.arrows === 1 && counts.boxes === 1 && counts.texts === 1, JSON.stringify(counts))
// Undo / redo
await page.keyboard.press('Control+z')
await page.waitForTimeout(200)
check('undo removes the last annotation', (await page.locator('.pdf-page[data-page="2"] .ink-text').count()) === 0)
await page.keyboard.press('Control+y')
await page.waitForTimeout(200)
check('redo restores it', (await page.locator('.pdf-page[data-page="2"] .ink-text').count()) === 1)
// Select, move and delete the rectangle
await page.mouse.click(sheet.x + 100, sheet.y + 505)
await page.waitForTimeout(150)
check('selection tool selects a shape', (await page.locator('.pdf-page[data-page="2"] .ink-selection').count()) === 1)
const yBefore = await page.evaluate(() => Number(document.querySelector('.pdf-page[data-page="2"] .ink-layer svg > rect[fill="none"]').getAttribute('y')))
await draw([
  [sheet.x + 100, sheet.y + 505],
  [sheet.x + 140, sheet.y + 560]
])
const yAfter = await page.evaluate(() => Number(document.querySelector('.pdf-page[data-page="2"] .ink-layer svg > rect[fill="none"]').getAttribute('y')))
check('selected shape can be moved', yAfter > yBefore + 10, `${yBefore} → ${yAfter}`)
await shot(page, '32-pdf-annotated')
await page.keyboard.press('Delete')
await page.waitForTimeout(200)
check('selected shape can be deleted', (await page.locator('.pdf-page[data-page="2"] .ink-layer svg > rect[fill="none"]').count()) === 0)
await page.click('.pdf-pane button:has-text("Done annotating")')

// ── Export an annotated copy; the original must be untouched ──
const annotatedPath = join(outDir, 'sample-book-annotated.pdf')
await stubSaveDialog(app, annotatedPath)
await page.click('.pdf-pane button[title^="Export an annotated copy"]')
const exported = await page
  .waitForFunction(() => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes('Annotated copy saved')), null, { timeout: 60000 })
  .then(() => true, () => false)
check('annotated copy written', exported && existsSync(annotatedPath) && statSync(annotatedPath).size > originalBytes.length)
const storedFile = readdirSync(stored).find((name) => name.endsWith('.pdf'))
check('stored original is byte-identical to the imported file', Buffer.compare(readFileSync(join(stored, storedFile)), originalBytes) === 0)

// ── Side by side: note and book ──
await row('Lesson 1').click()
await page.waitForTimeout(500)
check('two tabs open', (await page.locator('.doc-tab').count()) === 2)
await page.click('.dock-actions button[title^="Move this tab to a new pane on the right"]')
await page.waitForTimeout(700)
const panes = await page.evaluate(() => ({
  note: !!document.querySelector('.note-pane')?.offsetWidth,
  pdf: !!document.querySelector('.pdf-pane')?.offsetWidth,
  groups: document.querySelectorAll('.dv-groupview').length
}))
check('note and PDF visible side by side', panes.note && panes.pdf && panes.groups === 2, JSON.stringify(panes))
await shot(page, '33-side-by-side')

// ── Persistence: reading position, annotations, bookmark, layout ──
await page.waitForTimeout(1500)
await app.close()
;({ app, page } = await launch({ fresh: false, dataDir }))
await page.waitForSelector('.pdf-page canvas', { timeout: 30000 })
await page.waitForTimeout(1500)
const restored = await page.evaluate(() => ({
  groups: document.querySelectorAll('.dv-groupview').length,
  note: !!document.querySelector('.note-pane')?.offsetWidth,
  pdfPage: document.querySelector('.pdf-pane input[title="Go to page"]')?.value,
  inkOnPage2: document.querySelector('.pdf-page[data-page="2"] .ink-layer svg')?.children.length ?? 0
}))
check('workspace layout restored', restored.groups === 2 && restored.note, JSON.stringify(restored))
check('last-read page remembered', restored.pdfPage === '2', restored.pdfPage)
check('annotations persisted', restored.inkOnPage2 >= 3, String(restored.inkOnPage2))
await page.click('.pdf-pane button[title="Bookmarks"]')
check('bookmark persisted', ((await page.locator('.pdf-list-row').first().textContent()) ?? '').includes('Page 5'))
await app.close()

console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
