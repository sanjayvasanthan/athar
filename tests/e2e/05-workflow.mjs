import { existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { makeSamplePdf } from './fixtures.mjs'
import { check, failureCount, fileMenu, launch, outDir, passWelcome, shot, stubOpenDialog, stubSaveDialog } from './harness.mjs'

const samplePdf = await makeSamplePdf(join(outDir, 'books-05', 'sample-book.pdf'), 12)
let { app, page, dataDir } = await launch()
await passWelcome(page)

const row = (name) => page.locator('.sidebar .tree-row', { hasText: name }).first()
const rowNames = () => page.locator('.sidebar .tree-row .name').allTextContents()
const renameTo = async (name) => {
  await page.waitForSelector('.tree-row input.rename')
  await page.fill('.tree-row input.rename', name)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.tree-row input.rename', { state: 'detached' })
}
const toastSeen = (text, timeout = 30000) =>
  page.waitForFunction((needle) => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes(needle)), text, { timeout }).then(() => true, () => false)
const waitSaved = () => page.waitForFunction(() => [...document.querySelectorAll('.save-state')].every((element) => element.textContent .startsWith('Saved')), null, { timeout: 10000 })

// ── A note created from a template ──
await page.click('.sidebar-head button[title^="New note from template"]')
await page.waitForSelector('.template-card')
check('built-in templates listed (Blank, Lesson, Explanation, Verse-by-verse, Review)', (await page.locator('.template-card').count()) === 5)
await page.click('.template-card:has-text("Lesson notes")')
await page.fill('.dialog input[placeholder]', 'Sharḥ Lesson 3')
await page.click('.dialog .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.waitForTimeout(600)
const lesson = await page.evaluate(() => {
  const content = document.querySelector('.note-content')
  return {
    lines: [...content.children].map((element) => element.tagName === 'HR' ? '—' : element.textContent.trim()),
    font: getComputedStyle(content).fontFamily,
    footer: document.querySelector('.note-pane .hf-zone.footer .hf-text')?.textContent.trim(),
    header: document.querySelector('.note-pane .hf-zone.header .hf-text')?.textContent ?? ''
  }
})
check('template inserted (a blank page under a first-page title header)', JSON.stringify(lesson.lines) === JSON.stringify(['']) && lesson.header.includes('Book Title'), JSON.stringify(lesson))
check('the template is in Calibri, with page numbers at the bottom right', lesson.font.includes('Athar Calibri') && lesson.footer === '1', JSON.stringify(lesson))
await shot(page, '40-template-note')

// Type something searchable, in Arabic and transliteration
// (The template leaves an empty line under its heading for the notes themselves.)
await page.locator('.note-content > p').last().click()
await page.keyboard.press('End')
await page.keyboard.type('Opening statement — the ḥadīth of Jibrīl explains Islām, Īmān and Iḥsān. ')
await page.keyboard.insertText('قَالَ رَسُولُ اللَّهِ صلى الله عليه وسلم')

// ── Handwriting on the note ──
await page.keyboard.press('Control+d')
await page.waitForSelector('.ink-layer.active')
const sheet = await page.locator('.page-sheet').first().boundingBox()
const draw = async (points) => {
  await page.mouse.move(points[0][0], points[0][1])
  await page.mouse.down()
  for (const [x, y] of points.slice(1)) await page.mouse.move(x, y, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(120)
}
await draw([
  [sheet.x + 500, sheet.y + 160],
  [sheet.x + 560, sheet.y + 200],
  [sheet.x + 620, sheet.y + 150],
  [sheet.x + 680, sheet.y + 210]
])
await page.click('.note-pane button[title="Highlighter"]')
await draw([
  [sheet.x + 120, sheet.y + 262],
  [sheet.x + 420, sheet.y + 262]
])
await page.click('.note-pane button[title^="Ellipse"]')
await draw([
  [sheet.x + 480, sheet.y + 300],
  [sheet.x + 640, sheet.y + 380]
])
const inkCount = () => page.evaluate(() => document.querySelector('.ink-page .ink-layer svg')?.querySelectorAll(':scope > path, :scope > ellipse').length ?? 0)
check('pen, highlighter and ellipse drawn on the page', (await inkCount()) === 3, String(await inkCount()))
await page.click('.note-pane button[title^="Stroke eraser"]')
await draw([
  [sheet.x + 470, sheet.y + 340],
  [sheet.x + 490, sheet.y + 340]
])
check('stroke eraser removes what it touches', (await inkCount()) === 2, String(await inkCount()))
await page.keyboard.press('Control+z')
await page.waitForTimeout(150)
check('drawing undo restores it', (await inkCount()) === 3)
// The normal eraser rubs out only what it passes over: a stroke across the highlight leaves its two ends.
await page.click('.note-pane button[title^="Eraser"]')
await draw([
  [sheet.x + 270, sheet.y + 236],
  [sheet.x + 270, sheet.y + 288]
])
const rubbed = await page.evaluate(() => {
  const paths = [...document.querySelectorAll('.ink-page .ink-layer svg > path')].filter((path) => path.style.mixBlendMode === 'multiply')
  return paths.map((path) => {
    const box = path.getBBox()
    return [Math.round(box.x), Math.round(box.x + box.width)]
  })
})
rubbed.sort((a, b) => a[0] - b[0])
check('eraser cuts the highlight in two where it passes', rubbed.length === 2 && (await inkCount()) === 4, JSON.stringify(rubbed))
// Both ends keep their length; the gap between them is about the eraser's width (14).
const gap = rubbed.length === 2 ? rubbed[1][0] - rubbed[0][1] : -1
check('only the part under the eraser is gone', gap >= 10 && gap <= 22 && rubbed.every(([from, to]) => to - from > 120), JSON.stringify({ rubbed, gap }))
await shot(page, '41b-partial-eraser')
await page.keyboard.press('Control+z')
await page.waitForTimeout(150)
check('undo puts the rubbed part back', (await inkCount()) === 3)
await shot(page, '41-handwriting')
await page.keyboard.press('Escape')
await page.waitForTimeout(200)
check('typing still works after drawing', (await page.locator('.ink-layer.active').count()) === 0)
await waitSaved()

// Handwriting survives PDF export
const pdfPath = join(outDir, 'ink-export.pdf')
await stubSaveDialog(app, pdfPath)
await fileMenu(page, 'Download', 'PDF document')
check('note with handwriting exported to PDF', (await toastSeen('Saved to', 90000)) && existsSync(pdfPath) && statSync(pdfPath).size > 15000)

// ── A second note, a folder, and a PDF ──
await page.click('.sidebar-scroll', { position: { x: 100, y: 400 } }) // clear selection → top level
await page.click('.sidebar-head button[title^="New folder"]')
await renameTo('Fiqh')
await stubOpenDialog(app, [samplePdf])
await row('Fiqh').click()
await page.click('.sidebar-head button[title^="Import PDF"]')
await page.waitForSelector('.pdf-page canvas', { timeout: 30000 })
await page.waitForTimeout(2500) // text indexing

// ── Library-wide search ──
const search = page.locator('.titlebar .search-box input')
await search.fill('hadith of jibril')
await page.waitForSelector('.search-result', { timeout: 10000 })
check('search ignores diacritics (hadith → ḥadīth)', ((await page.locator('.search-result').first().textContent()) ?? '').includes('Sharḥ Lesson 3'))
await search.fill('رسول الله')
await page.waitForFunction(() => document.querySelector('.search-result .snippet mark'), null, { timeout: 10000 })
check('Arabic search matches vocalised text', ((await page.locator('.search-result .snippet').first().textContent()) ?? '').includes('رَسُولُ'))
await search.fill('sample page 9')
await page.waitForFunction(() => [...document.querySelectorAll('.search-result .snippet .page')].some((element) => element.textContent === 'p. 9'), null, { timeout: 15000 })
check('PDF text is searchable, with page numbers', true)
check('result shows its folder', ((await page.locator('.search-result .path').first().textContent()) ?? '').includes('Fiqh'))
await shot(page, '42-search')
await page.locator('.search-result .snippet', { has: page.locator('.page', { hasText: 'p. 9' }) }).first().click()
await page.waitForTimeout(1500)
check('clicking a result opens the PDF at that page', (await page.locator('.pdf-pane input[title="Go to page"]').inputValue()) === '9')
await search.fill('fiqh')
await page.waitForSelector('.search-result', { timeout: 10000 })
check('folder names are searchable', ((await page.locator('.search-result').first().textContent()) ?? '').includes('Fiqh'))
await search.fill('')

// ── Link from the note to a PDF page ──
await page.click('.pdf-pane button[title^="Copy a link to this page"]')
await row('Sharḥ Lesson 3').click()
await page.waitForTimeout(400)
await page.locator('.note-content p', { hasText: 'Opening statement' }).click()
await page.keyboard.press('End')
await page.keyboard.press('Control+k')
await page.waitForSelector('.dialog .link-list')
await page.click('.dialog .btn.primary') // the copied link is pre-selected
await page.waitForSelector('.dialog', { state: 'detached' })
const href = await page.locator('.note-content a').first().getAttribute('href')
check('internal link inserted', /^athar:\/\/open\/[0-9a-f-]+\?page=9$/.test(href ?? ''), href ?? '')
// Close the PDF tab, then follow the link
await page.locator('.doc-tab', { hasText: 'sample-book' }).locator('.close').click()
await page.waitForTimeout(300)
await page.locator('.note-content a').first().click({ modifiers: ['Control'] })
await page.waitForSelector('.pdf-page canvas', { timeout: 30000 })
await page.waitForTimeout(1200)
check('Ctrl+click on the link opens the PDF at page 9', (await page.locator('.pdf-pane input[title="Go to page"]').inputValue()) === '9')
check('linked document opens beside the note', (await page.locator('.dv-groupview').count()) === 2)

// ── Move, favourite, sort, delete, restore ──
await row('Sharḥ Lesson 3').click({ button: 'right' })
await page.click('.menu-item:has-text("Move to…")')
await page.locator('.dialog .tree-row', { hasText: 'Fiqh' }).click()
await page.click('.dialog .btn.primary')
await page.waitForTimeout(500)
const indent = (name) => row(name).evaluate((element) => parseInt(element.style.paddingInlineStart))
check('note moved into the folder', (await indent('Sharḥ Lesson 3')) > (await indent('Fiqh')))
await row('Fiqh').click({ button: 'right' })
await page.click('.menu-item:has-text("Add to favourites")')
await page.waitForTimeout(300)
check('favourites section appears', (await page.locator('.sidebar-section', { hasText: 'Favourites' }).count()) === 1)
await row('Sharḥ Lesson 3').click({ button: 'right' })
await page.click('.menu-item:has-text("Delete")')
await page.waitForTimeout(500)
check('deleted note leaves the library and its tab closes', !(await rowNames()).includes('Sharḥ Lesson 3') && (await page.locator('.doc-tab', { hasText: 'Sharḥ' }).count()) === 0)
await page.click('.sidebar-foot button')
await page.waitForSelector('.trash-row')
check('deleted note is in the Trash', ((await page.locator('.trash-row').first().textContent()) ?? '').includes('Sharḥ Lesson 3'))
await page.click('.trash-row .btn')
await page.click('.dialog .btn.primary')
await page.waitForTimeout(400)
check('restored note returns to its folder', (await rowNames()).includes('Sharḥ Lesson 3') && (await indent('Sharḥ Lesson 3')) > (await indent('Fiqh')))

// ── Theme switching never changes the page colour ──
await page.keyboard.press('Control+Shift+D')
await page.waitForTimeout(300)
await row('Sharḥ Lesson 3').click()
await page.waitForSelector('.note-content')
const black = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  page: getComputedStyle(document.querySelector('.page-sheet')).backgroundColor,
  bg: getComputedStyle(document.body).backgroundColor,
  accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
}))
check('black theme applied to the interface (white is the default)', black.theme === 'black' && black.bg !== 'rgb(255, 255, 255)', JSON.stringify(black))
check('page stays white and the accent stays light blue', black.page === 'rgb(255, 255, 255)' && black.accent === '#5bb8f5', JSON.stringify(black))
await page.waitForTimeout(500)
await shot(page, '43-black-theme')

// ── Backup, permanent delete, restore ──
await page.keyboard.press('Control+,')
await page.click('.settings-nav button:has-text("Backup")')
await page.click('.settings-page .btn.primary')
const tb = Date.now()
await page.evaluate(() => { window.__t = []; new MutationObserver(() => { for (const e of document.querySelectorAll('.toast')) { const s = e.textContent + ' ' + document.visibilityState; if (!window.__t.includes(s)) window.__t.push(s) } }).observe(document.body, { childList: true, subtree: true }) })
const backupToast = await toastSeen('Backup created', 60000)
console.log('  backup took', Date.now() - tb)
check('backup created', backupToast, JSON.stringify(await page.evaluate(() => [[...document.querySelectorAll('.toast')].map((e) => e.textContent), document.querySelector('.settings-page .btn.primary')?.disabled, window.__t])))
const backupDir = join(dataDir, 'Documents', 'Athar Backups')
check('backup file exists on disk', existsSync(backupDir) && readdirSync(backupDir).some((name) => name.endsWith('.atharbackup')))
await page.click('.dialog-head .icon-btn')
await row('Sharḥ Lesson 3').click({ button: 'right' })
await page.click('.menu-item:has-text("Delete")')
await page.click('.sidebar-foot button')
await page.click('.dialog .btn.danger')
await page.click('.dialog .btn.danger >> nth=-1')
await page.waitForTimeout(600)
await page.keyboard.press('Escape')
check('note permanently deleted', !(await rowNames()).includes('Sharḥ Lesson 3'))
await page.keyboard.press('Control+,')
await page.click('.settings-nav button:has-text("Backup")')
await page.click('.shortcut-row .btn:has-text("Restore")')
await page.click('.dialog .btn.primary >> nth=-1')
await page.waitForSelector('.sidebar .tree-row', { timeout: 30000 })
await page.waitForTimeout(1500)
await row('Fiqh').click().catch(() => undefined)
await page.waitForTimeout(400)
let names = await rowNames()
if (!names.includes('Sharḥ Lesson 3')) {
  await row('Fiqh').click()
  await page.waitForTimeout(400)
  names = await rowNames()
}
check('restoring the backup brings the note back', names.includes('Sharḥ Lesson 3'), JSON.stringify(names))
check('theme setting survived the restore', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'black')

// ── Settings persist after a restart ──
await page.waitForTimeout(800)
await app.close()
;({ app, page } = await launch({ fresh: false, dataDir }))
await page.waitForSelector('.sidebar .tree-row', { timeout: 20000 })
check('theme persists between sessions', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'black')
check('favourite persists between sessions', (await page.locator('.sidebar-section', { hasText: 'Favourites' }).count()) === 1)
await app.close()

console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
