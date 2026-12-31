// Athar 1.5: lists in Word copies, dates and words in the interface language, menus that open the right way in
// right-to-left languages, undoing a highlight in a book without the drawing tools, and highlights over two pages.
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { PDFDocument } from 'pdf-lib'
import { check, failureCount, fileMenu, launch, outDir, passWelcome, shot, stubOpenDialog, stubSaveDialog, tabsSettled } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'word-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)
await page.waitForTimeout(600)

// ── Word lists ──
await page.keyboard.press('Control+n')
await page.waitForTimeout(500)
await page.keyboard.press('Enter')
await tabsSettled(page)
await page.locator('.note-pane:visible .note-content').click()
await page.evaluate(() => {
  const { editor } = document.querySelector('.note-pane .note-content')
  editor.commands.setContent('<ol><li><p>one</p></li><li><p>two</p></li></ol><p>between</p><ol><li><p>fresh</p></li></ol><p>x</p><ol start="5" data-list-style="upper-roman"><li><p>five</p></li></ol><ul><li><p>dot</p></li></ul>', true)
})
const wordPath = join(outDir, 'lists.docx')
await stubSaveDialog(app, wordPath)
await fileMenu(page, 'Download', 'Word')
await page.waitForTimeout(1500)
const zip = readFileSync(wordPath)
/** One file out of the Word copy, which is a zip. */
const unzip = (name) => {
  for (let at = zip.indexOf('PK\x01\x02', 0, 'latin1'); at >= 0; at = zip.indexOf('PK\x01\x02', at + 4, 'latin1')) {
    if (zip.toString('utf8', at + 46, at + 46 + zip.readUInt16LE(at + 28)) !== name) continue
    const local = zip.readUInt32LE(at + 42)
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const data = zip.subarray(start, start + zip.readUInt32LE(at + 20))
    return (zip.readUInt16LE(at + 10) === 8 ? inflateRawSync(data) : data).toString('utf8')
  }
  return ''
}
const body = unzip('word/document.xml')
const numbering = unzip('word/numbering.xml')
const numberOf = (text) => new RegExp(`<w:numId w:val="(\\d+)"/>(?:(?!</w:p>).)*?>${text}<`, 's').exec(body)?.[1]
const abstractOf = (id) => new RegExp(`<w:num [^>]*w:numId="${id}"[^>]*>\\s*<w:abstractNumId w:val="(\\d+)"`).exec(numbering)?.[1]
const definition = (text) => new RegExp(`<w:abstractNum [^>]*w:abstractNumId="${abstractOf(numberOf(text))}"[^>]*>.*?</w:abstractNum>`, 's').exec(numbering)?.[0] ?? ''
check('items of one list share their numbering', numberOf('one') === numberOf('two') && !!numberOf('one'))
check('the next list starts again', abstractOf(numberOf('one')) !== abstractOf(numberOf('fresh')))
check('a list that starts at five in Roman numerals does so in Word', /w:start w:val="5"/.test(definition('five')) && /upperRoman/.test(definition('five')), definition('five').slice(0, 200))

// ── A dialog that leaves the cursor in the note still closes with Escape ──
await page.locator('.note-pane:visible .tb-insert').first().click()
await page.locator('.popover .menu-item', { hasText: 'Special characters' }).click()
await page.click('.char-cell >> nth=0')
await page.waitForFunction(() => document.activeElement.classList.contains('note-content'))
await page.keyboard.press('Escape')
await page.waitForTimeout(350)
check('Escape closes the special characters after one is chosen', (await page.locator('.dialog').count()) === 0)

// ── A highlight in a book ──
const book = await PDFDocument.create()
for (let i = 0; i < 3; i++) book.addPage([595, 842]).drawText(`Knowledge is sought before action ${i + 1}`, { x: 60, y: i % 2 ? 780 : 60, size: 20 })
const bookPath = join(outDir, 'short-book.pdf')
writeFileSync(bookPath, await book.save())
await stubOpenDialog(app, [bookPath])
await page.keyboard.press('Control+o')
await page.waitForSelector('.pdf-page .textLayer span', { timeout: 15000 })
await page.waitForTimeout(600)
// To where page one ends and page two begins.
await page.evaluate(() => {
  const second = document.querySelector('.pdf-page[data-page="2"]')
  document.querySelector('.pdf-scroll').scrollTop = second.offsetTop - 300
})
await page.waitForSelector('.pdf-page[data-page="2"] .textLayer span')
await page.waitForTimeout(500)
const highlight = async () => {
  await page.evaluate(() => {
    const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span, .pdf-page[data-page="2"] .textLayer span')].filter((span) => span.textContent.includes('Knowledge'))
    const range = document.createRange()
    range.setStart(spans[0].firstChild, 0)
    range.setEnd(spans[1].firstChild, 9)
    const selection = getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    document.querySelector('.pdf-scroll').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })
  await page.waitForSelector('.pdf-selection-menu', { timeout: 3000 }).catch(() => undefined)
}
await highlight()
await page.locator('.pdf-selection-menu .color-swatch').first().click({ timeout: 3000 }).catch(() => undefined)
await page.waitForTimeout(400)
const marks = () => page.locator('.pdf-page .ink-layer svg rect').count()
const made = await marks()
check('a highlight over two pages is made', made >= 2, String(made))
await page.keyboard.press('Control+z')
await page.waitForTimeout(300)
check('one Ctrl+Z takes it off both pages, without the drawing tools', (await marks()) === 0, String(await marks()))
await page.keyboard.press('Control+y')
await page.waitForTimeout(300)
check('Ctrl+Y puts it back', (await marks()) === made)
await shot(page, '24-highlight')

// ── Arabic ──
await page.evaluate(async () => window.athar.api.saveSettings({ ...(await window.athar.api.getSettings()), uiLanguage: 'ar' }))
await page.waitForTimeout(300)
await page.reload()
await page.waitForSelector('.tree-row')
await page.waitForTimeout(900)
check('the interface reads from the right', (await page.evaluate(() => document.documentElement.dir)) === 'rtl')
const note = page.locator('.tree-row[data-kind="note"]').first()
await note.click()
await page.waitForTimeout(700)
await page.locator('.note-pane:visible .tb-file').first().click()
const entry = page.locator('.popover .menu-item[aria-haspopup]').first()
await entry.hover()
await page.waitForTimeout(500)
const boxes = [await page.locator('.popover').first().boundingBox(), await page.locator('.popover').nth(1).boundingBox()]
check('a menu inside a menu opens to the left', boxes[1].x + boxes[1].width <= boxes[0].x + 12, JSON.stringify(boxes))
await shot(page, '24-arabic-menu')
await page.keyboard.press('Escape')
await page.keyboard.press('Escape')
const folderPad = await note.evaluate((element) => [getComputedStyle(element).paddingRight, getComputedStyle(element).direction])
check('library rows are indented from the right', parseFloat(folderPad[0]) >= 4 && folderPad[1] === 'rtl', folderPad.join())
await page.locator('.sidebar-foot button').click()
await page.waitForTimeout(400)
await shot(page, '24-arabic')
check('no errors on the page', errors.length === 0, errors.join(' | '))
await app.close()
console.log(failureCount() ? `${failureCount()} failed` : 'all good')
process.exit(failureCount() ? 1 : 0)
