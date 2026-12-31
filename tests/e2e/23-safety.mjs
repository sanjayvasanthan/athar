// Athar 1.5: nothing is lost and nothing gets stuck. Failed saves (closing a tab, closing the window), a damaged
// library list, whole pages and Ctrl+Z, pictures that are pasted, books with pages of different sizes, tabs that are
// closed and opened quickly, renaming while searching, and the library from the keyboard.
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { notePlainText } from '../../src/shared/plainText.ts'
import { check, failureCount, launch, outDir, passWelcome, shot, stubOpenDialog, tabsSettled } from './harness.mjs'

const dataDir = join(outDir, 'safety-data')
let { app, page } = await launch({ dataDir })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)
await page.waitForTimeout(600)
const editor = () => page.locator('.note-pane:visible .note-content.editor, .note-pane:visible .note-content').first()
const toastText = () => page.locator('.toast').allInnerTexts().then((all) => all.join(' | '))
const newNote = async (text) => {
  await page.keyboard.press('Control+n')
  await page.waitForTimeout(500)
  if (await page.locator('input.rename').count()) await page.keyboard.press('Enter')
  await tabsSettled(page)
  await editor().click()
  if (text) await page.keyboard.type(text)
}
const pages = () => page.locator('.note-pane:visible .page-sheet').count()
const tabs = () => page.locator('.dv-tab').count()

// ── Pictures ──
await newNote('Before')
const paste = (withText) =>
  page.evaluate(async (withText) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 60, height: 40 })
    canvas.getContext('2d').fillRect(0, 0, 60, 40)
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'))
    const data = new DataTransfer()
    data.items.add(new File([blob], 'shot.png', { type: 'image/png' }))
    if (withText) data.setData('text/plain', 'words from Word')
    const target = [...document.querySelectorAll('.note-pane .note-content')].find((element) => element.checkVisibility({ visibilityProperty: true }))
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, withText)
await paste(false)
await page.waitForTimeout(500)
check('a pasted screenshot goes into the note', (await editor().locator('img[src^="data:image/png"]').count()) === 1)
await paste(true)
await page.waitForTimeout(400)
check('text copied together with a picture of it is pasted as text', (await editor().locator('img[src^="data:"]').count()) === 1 && (await editor().innerText()).includes('words from Word'))

// ── The text used by search ──
await newNote('First line')
await page.evaluate(() => {
  const { editor } = [...document.querySelectorAll('.note-pane .note-content')].find((element) => element.checkVisibility({ visibilityProperty: true }))
  editor.commands.setContent('<h1>Title</h1><p>One<br>two</p><ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul><p></p><blockquote><p>q</p><p>r</p></blockquote><table><tbody><tr><td><p>c1</p></td><td><p>c2</p></td></tr></tbody></table><p>end</p>', true)
  editor.chain().focus('end').insertFootnote().run()
  editor.chain().focus('start').insertPageBreak().run()
  editor.chain().focus('end').insertTableOfContents?.().run()
})
const texts = await page.evaluate(() => {
  const { editor } = [...document.querySelectorAll('.note-pane .note-content')].find((element) => element.checkVisibility({ visibilityProperty: true }))
  return { json: editor.getJSON(), text: editor.getText({ blockSeparator: '\n' }) }
})
check('text worked out from a saved note is the same as the editor’s', notePlainText(texts.json) === texts.text, JSON.stringify([notePlainText(texts.json), texts.text]))

// ── Whole pages, their drawings and Ctrl+Z ──
await newNote('Page one')
for (const text of ['Page two', 'Page three']) {
  await page.keyboard.press('Control+Enter')
  await page.keyboard.type(text)
}
await page.waitForTimeout(500)
check('three pages to work with', (await pages()) === 3, String(await pages()))
await page.keyboard.press('Control+d')
await page.waitForTimeout(300)
await page.evaluate(() => {
  const scroller = [...document.querySelectorAll('.note-pane .note-zoom')].find((element) => element.checkVisibility({ visibilityProperty: true })).parentElement
  scroller.scrollTop = 0
})
await page.waitForTimeout(300)
const sheet = await page.locator('.note-pane:visible .page-sheet').first().boundingBox()
await page.mouse.move(sheet.x + 200, sheet.y + 300)
await page.mouse.down()
await page.mouse.move(sheet.x + 320, sheet.y + 360, { steps: 6 })
await page.mouse.up()
await page.waitForTimeout(250)
const strokes = () => page.locator('.note-pane:visible .ink-page svg path').count()
check('a line is drawn on page one', (await strokes()) === 1, String(await strokes()))
const pageMenu = async (label) => {
  await page.locator('.note-pane:visible button[title="Add, move or delete pages"]').click()
  await page.locator('.popover .menu-item', { hasText: label }).click()
  await page.waitForTimeout(600)
}
await pageMenu('Delete this page')
check('deleting page one takes its text and its drawing', !(await editor().innerText()).includes('Page one') && (await strokes()) === 0 && (await pages()) === 2, `${await strokes()} strokes, ${await pages()} pages`)
await page.keyboard.press('Control+z')
await page.waitForTimeout(600)
check('one Ctrl+Z brings back the text and the drawing', (await editor().innerText()).includes('Page one') && (await strokes()) === 1 && (await pages()) === 3, `${await strokes()} strokes, ${await pages()} pages`)
await page.keyboard.press('Control+y')
await page.waitForTimeout(600)
check('Ctrl+Y deletes it again', !(await editor().innerText()).includes('Page one') && (await strokes()) === 0)
await page.keyboard.press('Control+z')
await page.waitForTimeout(500)
await page.keyboard.press('Control+z')
await page.waitForTimeout(400)
check('the next Ctrl+Z takes back the drawing only', (await strokes()) === 0 && (await editor().innerText()).includes('Page one'))
await page.keyboard.press('Control+d')

// ── Tabs closed and opened quickly ──
const before = await tabs()
await page.keyboard.press('Control+w')
await page.keyboard.press('Control+w')
await page.waitForTimeout(900)
check('two quick Ctrl+W close two tabs', (await tabs()) === before - 2, `${before} → ${await tabs()}`)
await newNote('Reopened quickly')
await page.waitForTimeout(1200)
const rowId = await page.locator('.tree-row.selected').first().getAttribute('data-tree-id')
await page.keyboard.press('Control+w')
await page.locator(`.tree-row[data-tree-id="${rowId}"]`).click()
await page.waitForTimeout(900)
check('a note opened again while its tab is closing stays open', (await page.locator('.note-pane:visible').count()) === 1 && (await editor().innerText()).includes('Reopened quickly'))

// ── A save that fails ──
const breakSaving = (broken) =>
  app.evaluate(({ ipcMain }, broken) => {
    const key = [...ipcMain._invokeHandlers.keys()].find((name) => name.endsWith('saveNote'))
    globalThis.realSave ??= ipcMain._invokeHandlers.get(key)
    ipcMain._invokeHandlers.set(key, broken ? async () => { throw new Error('disk full') } : globalThis.realSave)
  }, broken)
await breakSaving(true)
await editor().click()
await page.keyboard.press('Control+End')
await page.keyboard.type(' precious words')
await page.keyboard.press('Control+w')
await page.waitForSelector('.dialog', { timeout: 5000 }).catch(() => undefined)
const asked = await page.locator('.dialog').innerText().catch(() => '')
check('closing a tab that cannot be saved asks first', /not saved/i.test(asked), asked.slice(0, 80))
check('…and Enter would keep it open, not throw the words away', await page.evaluate(() => document.activeElement.textContent === 'Keep it open'))
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
check('…and keeping it open keeps the words', (await editor().innerText()).includes('precious words'))
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
await page.waitForSelector('.dialog', { timeout: 6000 }).catch(() => undefined)
check('closing Athar asks too', /not saved/i.test(await page.locator('.dialog').innerText().catch(() => '')))
await shot(page, '23-unsaved')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await breakSaving(false)
await page.waitForTimeout(6500)
const saved = await page.evaluate((id) => window.athar.api.loadNote(id), rowId)
check('it is saved by itself once saving works again', JSON.stringify(saved.content).includes('precious words'))

// ── Renaming while searching, and the library from the keyboard ──
await page.click('input[placeholder*="earch"]')
await page.keyboard.type('precious')
await page.waitForSelector('.search-result')
check('search finds the new words', (await page.locator('.search-result').count()) === 1)
await page.keyboard.press('ArrowDown')
check('the down arrow goes into the results', await page.evaluate(() => document.activeElement.classList.contains('search-result')))
await page.keyboard.press('Escape')
await page.keyboard.press('Control+Shift+n')
await page.waitForTimeout(500)
check('a new folder can be named even while searching', (await page.locator('input.rename').count()) === 1)
await page.keyboard.type('Keyboard folder')
await page.keyboard.press('Enter')
await page.waitForTimeout(500)
await page.locator('.sidebar-scroll.tree').focus()
await page.keyboard.press('Home')
const first = await page.locator('.tree-row.selected').getAttribute('data-tree-id')
await page.keyboard.press('ArrowDown')
const second = await page.locator('.tree-row.selected').getAttribute('data-tree-id')
check('the arrow keys move through the library', first !== second && !!second)
const folder = page.locator('.tree-row[data-kind="folder"]', { hasText: 'Keyboard folder' })
await folder.click()
await page.locator('.sidebar-scroll.tree').focus()
await page.keyboard.press('ArrowLeft')
const closed = await folder.getAttribute('aria-expanded')
await page.keyboard.press('ArrowRight')
check('left and right close and open a folder', closed === 'false' && (await folder.getAttribute('aria-expanded')) === 'true')

// ── A book with pages of different sizes ──
const book = await PDFDocument.create()
for (let i = 0; i < 40; i++) book.addPage(i === 0 ? [700, 900] : i % 3 === 2 ? [1190, 842] : [595, 842]).drawText(`Page ${i + 1}`, { x: 50, y: 700, size: 24 })
const bookPath = join(outDir, 'mixed-sizes.pdf')
writeFileSync(bookPath, await book.save())
const notABook = join(outDir, 'not-a-book.pdf')
writeFileSync(notABook, 'hello')
await stubOpenDialog(app, [notABook, bookPath])
await page.keyboard.press('Control+o')
await page.waitForSelector('.pdf-page canvas', { timeout: 15000 })
await page.waitForTimeout(700)
check('one file that is not a PDF does not stop the others', /not-a-book/.test(await toastText()), await toastText())
await page.locator('.pdf-toolbar button', { hasText: /Fit width/ }).or(page.locator('button[title*="Fit width"]')).first().click().catch(() => undefined)
const jitter = await page.evaluate(async () => {
  const scroller = [...document.querySelectorAll('.pdf-scroll')].find((element) => element.checkVisibility({ visibilityProperty: true }))
  const seen = new Set()
  let jumps = 0
  for (let step = 0; step < 60; step++) {
    scroller.scrollTop += 220
    const before = scroller.querySelector('.pdf-page')?.style.getPropertyValue('--scale-factor')
    await new Promise((done) => setTimeout(done, 25))
    const widths = [...scroller.querySelectorAll('.pdf-page')].map((element) => element.style.getPropertyValue('--scale-factor'))
    for (const value of widths) seen.add(value)
    if (before && widths[0] !== before) jumps++
  }
  return { zooms: seen.size, jumps, scrolled: scroller.scrollTop }
})
check('the zoom stays the same all through a book of mixed page sizes', jitter.zooms === 1 && jitter.jumps === 0, JSON.stringify(jitter))
await page.waitForTimeout(1200)

// ── A damaged library list ──
await app.close()
const index = join(dataDir, 'Library', 'index.json')
const names = JSON.parse(readFileSync(index, 'utf8')).items.length
const whole = readFileSync(index, 'utf8')
writeFileSync(index, whole.slice(0, Math.floor(whole.length * 0.6)))
rmSync(`${index}.bak`, { force: true })
;({ app, page } = await launch({ fresh: false, dataDir }))
await page.waitForSelector('.tree-row', { timeout: 15000 })
await page.waitForTimeout(500)
const kept = await page.evaluate(() => window.athar.api.listItems().then((items) => items.length))
check('a damaged list is rebuilt with every note and book', kept >= names - 1 && kept > 3, `${kept} of ${names}`)
check('…and says so', /rebuilt/.test(await toastText()), await toastText())
check('…keeping the damaged file', readdirSync(join(index, '..')).some((name) => name.includes('damaged')))
check('no errors on the page', errors.length === 0, errors.join(' | '))
await app.close()
console.log(failureCount() ? `${failureCount()} failed` : 'all good')
process.exit(failureCount() ? 1 : 0)
