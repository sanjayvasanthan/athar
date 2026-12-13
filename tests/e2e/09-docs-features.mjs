// Athar 1.1: the Google Docs–style editing features and the 1.1 bug fixes.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { check, failureCount, fileMenu, insertMenu, launch, outDir, passWelcome, setStyle, shot, stubSaveDialog, tabsSettled } from './harness.mjs'

let { app, page, dataDir } = await launch({ dataDir: join(outDir, 'docs-data') })
await passWelcome(page)

const html = () => page.locator('.note-content').first().innerHTML()
const typeLines = async (lines) => {
  for (const line of lines) {
    await page.keyboard.insertText(line)
    await page.keyboard.press('Enter')
  }
}

await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.locator('.note-content').click()

// ── Fonts: Calibri for English and Arabic on Windows ──
const fontFamily = await page.evaluate(() => getComputedStyle(document.querySelector('.note-content')).fontFamily)
check('Calibri is the default font for English and Arabic', fontFamily.startsWith('"Athar Calibri 100", "Athar Calibri"'), fontFamily)
check('toolbar shows Calibri 11', ((await page.locator('.tb-font').textContent()) ?? '').includes('Calibri') && (await page.locator('.tb-size').inputValue()) === '11')

// ── Font size − / + ──
await page.keyboard.type('Size test')
await page.keyboard.press('Shift+Home')
await page.click('button[title^="Increase font size"]')
await page.click('button[title^="Increase font size"]')
const sizeShown = (value) => page.waitForFunction((v) => document.querySelector('.tb-size')?.value === v, value, { timeout: 3000 }).then(() => true, () => false)
check('+ increases the size by one point at a time', await sizeShown('13'), await page.locator('.tb-size').inputValue())
await page.click('button[title^="Decrease font size"]')
check('− decreases it', await sizeShown('12'))
await page.keyboard.press('End')
await page.keyboard.press('Enter')

// ── Honorifics take the surrounding font ──
await page.click('.tb-font')
await page.click('.font-menu .menu-item:has-text("Georgia")')
await page.keyboard.type('Imam Ahmad ')
await page.keyboard.press('Alt+1')
const honorificFont = await page.evaluate(() => {
  const span = document.querySelector('.note-content .honorific')
  return span ? { text: span.textContent, font: getComputedStyle(span).fontFamily } : null
})
check('honorific uses the font chosen for the sentence', !!honorificFont && honorificFont.font.includes('Georgia'), JSON.stringify(honorificFont))
check('Allah is written with its shadda and superscript alif', honorificFont?.text === 'رحمه اللّٰه', honorificFont?.text)
await page.keyboard.press('Enter')

// ── Tables are never indented inside a list ──
await page.click('button[title^="Bulleted list"]')
await page.keyboard.type('A bullet point')
await page.locator('.note-pane .tb-insert').click()
await page.locator('.table-grid-picker .cell').nth(1).click()
await page.waitForTimeout(300)
const tablePlacement = await page.evaluate(() => {
  const table = document.querySelector('.note-content table')
  const content = document.querySelector('.note-content')
  if (!table) return null
  const padding = parseFloat(getComputedStyle(content).paddingLeft)
  return { insideList: !!table.closest('li'), left: Math.round(table.getBoundingClientRect().left - content.getBoundingClientRect().left - padding) }
})
check('a table inserted from a list goes below it at full width', !!tablePlacement && !tablePlacement.insideList && Math.abs(tablePlacement.left) <= 1, JSON.stringify(tablePlacement))
await page.keyboard.type('Cell one')
await page.keyboard.press('Tab')
await page.keyboard.type('Cell two')
// Merge the two cells (select both, then Table options → Merge cells).
const firstCell = await page.locator('.note-content td').first().boundingBox()
const secondCell = await page.locator('.note-content td').nth(1).boundingBox()
await page.mouse.move(firstCell.x + 10, firstCell.y + firstCell.height / 2)
await page.mouse.down()
await page.mouse.move(secondCell.x + 20, secondCell.y + secondCell.height / 2, { steps: 5 })
await page.mouse.up()
await page.click('.context button:has-text("Table options")')
const mergeItem = page.getByRole('menuitem', { name: 'Merge cells', exact: true })
const mergeEnabled = await mergeItem.isEnabled()
if (mergeEnabled) await mergeItem.click()
else await page.keyboard.press('Escape')
check('cells can be merged', mergeEnabled && (await page.locator('.note-content td[colspan="2"]').count()) === 1)
await page.keyboard.press('Control+End')

// ── Find and replace ──
await typeLines(['The hadith of Jibril. Another hadith follows.'])
await page.keyboard.press('Control+h')
await page.fill('.find-bar input[placeholder="Find in note"]', 'hadith')
await page.fill('.find-bar input[placeholder="Replace with"]', 'ḥadīth')
await page.click('.find-bar .btn:has-text("Replace all")')
await page.waitForTimeout(200)
check('replace all changes every match', ((await page.locator('.note-content').first().textContent()) ?? '').includes('The ḥadīth of Jibril. Another ḥadīth follows.'))
await page.keyboard.press('Escape')

// ── Headings, outline and table of contents ──
await page.locator('.note-content').click()
await page.keyboard.press('Control+End')
await setStyle(page, 'h2')
await page.keyboard.insertText('First chapter')
await page.keyboard.press('Enter')
await typeLines(['Some text.'])
await setStyle(page, 'h2')
await page.keyboard.insertText('Second chapter')
await page.keyboard.press('Enter')
await page.keyboard.press('Control+Home')
await insertMenu(page, 'Table of contents', 'With page numbers')
await page.waitForTimeout(500)
const toc = await page.locator('.toc .toc-entry').allTextContents()
check('table of contents lists the headings with page numbers', toc.length === 2 && toc[0].includes('First chapter') && /1$/.test(toc[0]), JSON.stringify(toc))
await page.click('.islamic-row button[title="Document outline"]')
check('outline panel lists the headings', (await page.locator('.outline-item').count()) === 2)

// ── Comments ──
await page.locator('.note-content p', { hasText: 'Some text.' }).click()
await page.keyboard.press('Home')
await page.keyboard.press('Shift+End')
await page.keyboard.press('Control+Alt+m')
await page.waitForSelector('.comment-editor textarea')
await page.fill('.comment-editor textarea', 'Check this against the explanation.')
await page.click('.comment-editor .btn.primary')
check('comment saved and its text highlighted', (await page.locator('.comment-card .comment-text').textContent()) === 'Check this against the explanation.' && (await page.locator('.note-content .comment-mark').count()) >= 1)
await page.click('.comment-card button[title="Mark as resolved and hide"]')
check('comment can be resolved', (await page.locator('.comment-card:not(.resolved)').count()) === 0)

// ── Headers and footers ──
check('new notes start without page numbers, like Google Docs', (await page.locator('.note-pane:visible .hf-zone .hf-text').count()) === 0)
await insertMenu(page, 'Page numbers', 'Bottom right')
await page.waitForTimeout(300)
const footerText = await page.locator('.note-pane:visible .hf-zone.footer .hf-text').first().innerText()
check('Insert ▸ Page numbers adds them to the footer', footerText.trim() === '1', footerText)
await insertMenu(page, 'Headers & footers', 'Header')
await page.waitForSelector('.hf-editor')
await page.keyboard.type('Kitāb at-Tawḥīd — ')
await page.click('.hf-options .btn:has-text("Page number")')
await page.click('.hf-options .btn:has-text("Done")')
await page.waitForTimeout(300)
check('header added and shows the page number', ((await page.locator('.hf-zone.header .hf-text').first().innerText()) ?? '').trim() === 'Kitāb at-Tawḥīd — 1')

// ── Word count, special characters, language, version history ──
await page.keyboard.press('Control+Shift+c')
check('word count dialog opens', ((await page.locator('.dialog .count-table').textContent()) ?? '').includes('Words'))
await page.keyboard.press('Escape')
await insertMenu(page, 'Special characters')
await page.click('.char-cell[title="End of āyah"]')
await page.keyboard.press('Escape')
check('special character inserted', (await html()).includes('۝'))
await fileMenu(page, 'Language')
await page.fill('.dialog input[placeholder="Search languages"]', 'Urdu')
await page.click('.dialog .menu-item:has-text("Urdu")')
await page.click('.dialog .dialog-foot .btn.primary')
await page.waitForTimeout(400)
check('document language saved (main language stays first)', (await page.evaluate(() => document.querySelector('.note-content').getAttribute('lang'))) === 'en-US')

// ── Viewing mode ──
await page.click('.tb-mode')
await page.click('.popover .menu-item:has-text("Viewing")')
check('viewing mode makes the note read-only', (await page.evaluate(() => document.querySelector('.note-content').getAttribute('contenteditable'))) === 'false')
await page.click('.tb-mode')
await page.click('.popover .menu-item:has-text("Editing")')

// ── Drawing cursor is a dot by default ──
await page.keyboard.press('Control+d')
const drawing = await page.waitForSelector('.ink-layer.active', { timeout: 5000 }).then(() => true, () => false)
check('Ctrl+D starts drawing straight after choosing Editing', drawing, await page.evaluate(() => document.activeElement.className))

const cursor = await page.evaluate(() => getComputedStyle(document.querySelector('.ink-layer.active')).cursor)
check('the drawing cursor is a dot', cursor.includes('data:image/svg+xml') && cursor.includes('circle'), cursor.slice(0, 80))
await page.keyboard.press('Escape')
await shot(page, '90-docs-features')

// ── Ruler: dragging the left margin changes the page margin ──
const before = await page.evaluate(() => getComputedStyle(document.querySelector('.page-stack')).getPropertyValue('--pg-ml'))
const handle = page.locator('.ruler-handle.margin').first()
const box = await handle.boundingBox()
await page.mouse.move(box.x + 6, box.y + box.height / 2)
await page.mouse.down()
await page.mouse.move(box.x + 6 + 48, box.y + box.height / 2, { steps: 6 })
await page.mouse.up()
await page.waitForTimeout(300)
const after = await page.evaluate(() => getComputedStyle(document.querySelector('.page-stack')).getPropertyValue('--pg-ml'))
check('dragging the ruler margin widens the left margin', parseFloat(after) > parseFloat(before) + 30, `${before} → ${after}`)

// ── Make a copy, and copying a whole folder ──
await page.waitForFunction(() => document.querySelector('.save-state')?.textContent.startsWith('Saved'), null, { timeout: 10000 })
await fileMenu(page, 'Make a copy')
await page.click('.dialog .dialog-foot .btn.primary')
await page.waitForSelector('.doc-tab:has-text("Copy of")')
await tabsSettled(page)
check('Make a copy opens a copy of the note', (await page.locator('.sidebar .tree-row', { hasText: 'Copy of Untitled note' }).count()) === 1)
check('the copy keeps its header and comments', ((await page.locator('.note-pane:visible .hf-zone.header .hf-text').first().innerText()) ?? '').includes('Kitāb'))

// ── Export: the PDF has every page, with the header ──
await page.locator('.note-pane:visible .note-content').click()
await page.keyboard.press('Control+End')
for (let i = 0; i < 70; i++) await page.keyboard.insertText(`Line ${i} of a long note so that it runs over several pages.\n`)
await page.waitForTimeout(1500)
const pdfPath = join(outDir, 'docs-export.pdf')
await stubSaveDialog(app, pdfPath)
await fileMenu(page, 'Download', 'PDF document')
await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes('Saved to')), null, { timeout: 90000 })
const sheets = await page.locator('.note-pane:visible .page-sheet').count()
const pdfPages = (readFileSync(pdfPath, 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
check('the PDF contains every page of the note', sheets >= 2 && pdfPages === sheets, `${pdfPages} PDF pages for ${sheets} note pages`)
check('pages stay visible after downloading', (await page.locator('.note-pane:visible .page-sheet').count()) === sheets)

// ── Version history ──
await fileMenu(page, 'Version history')
await page.waitForSelector('.history-item')
check('version history lists saved versions', (await page.locator('.history-item').count()) >= 1)
await page.keyboard.press('Escape')

// ── Reopening a long note shows every page (1.0 bug) ──
await page.waitForFunction(() => document.querySelector('.save-state')?.textContent.startsWith('Saved'), null, { timeout: 10000 })
await page.locator('.doc-tab', { hasText: 'Copy of' }).locator('.close').click()
await page.waitForTimeout(300)
await page.locator('.sidebar .tree-row', { hasText: 'Copy of' }).click()
await page.waitForSelector('.note-pane:visible .page-sheet')
await page.waitForTimeout(2500)
check('a reopened note shows all of its pages', (await page.locator('.note-pane:visible .page-sheet').count()) === sheets, String(await page.locator('.note-pane:visible .page-sheet').count()))

// ── Right-click menu ──
await page.locator('.note-pane:visible .note-content p').nth(3).click()
const point = await page.locator('.note-pane:visible .note-content p').nth(3).boundingBox()
await app.evaluate(({ BrowserWindow }, at) => {
  BrowserWindow.getAllWindows()[0].webContents.emit('context-menu', {}, { x: at.x, y: at.y, misspelledWord: 'hadeeth', dictionarySuggestions: ['hadith'], isEditable: true, selectionText: '' })
}, { x: Math.round(point.x + 20), y: Math.round(point.y + 5) })
await page.waitForSelector('.popover .menu')
const menu = await page.locator('.popover .menu-item').allTextContents()
check('right-click menu offers spelling suggestions, clipboard and comment', menu.some((label) => label.includes('hadith')) && menu.some((label) => label.includes('Paste without formatting')) && menu.some((label) => label.includes('Comment')), menu.join(' | '))
await page.keyboard.press('Escape')

// ── Interface language ──
await page.keyboard.press('Control+,')
await page.locator('.settings-page select').first().selectOption('ar')
await page.waitForEvent('load', { timeout: 20000 }).catch(() => undefined)
await page.waitForSelector('.titlebar', { timeout: 20000 })
await page.waitForTimeout(1500)
const rtl = await page.evaluate(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, search: document.querySelector('.titlebar .search-box input')?.getAttribute('placeholder') }))
check('choosing Arabic mirrors the interface', rtl.dir === 'rtl' && rtl.lang === 'ar', JSON.stringify(rtl))
check('interface labels are translated', !!rtl.search && !rtl.search.startsWith('Search folders'), rtl.search ?? '')
const pageDir = await page.evaluate(() => document.querySelector('.page-stack')?.getAttribute('dir'))
check('note pages are not mirrored by an Arabic interface', pageDir === 'ltr', String(pageDir))
await shot(page, '91-arabic-interface')

await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
