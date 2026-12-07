/**
 * Opens a library made by an older packaged Athar in a newer one.
 *
 *   node tests/e2e/10-upgrade.mjs <old Athar.exe> <new Athar.exe>
 *
 * Both run against a throw-away data folder, so the real library is untouched.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'
import { makeSamplePdf } from './fixtures.mjs'
import { check, failureCount, fileMenu, outDir, passWelcome, shot, stubOpenDialog, stubSaveDialog } from './harness.mjs'

const [oldExe, newExe] = process.argv.slice(2)
if (!oldExe || !newExe || !existsSync(oldExe) || !existsSync(newExe)) {
  console.error('Pass the paths of the old and the new Athar.exe')
  process.exit(2)
}
const dataDir = join(outDir, 'upgrade-data')
rmSync(dataDir, { recursive: true, force: true })
mkdirSync(dataDir, { recursive: true })
const samplePdf = await makeSamplePdf(join(outDir, 'sample-book.pdf'), 6)
const env = { ...process.env, ATHAR_DATA_DIR: dataDir }
const saved = (page) => page.waitForFunction(() => [...document.querySelectorAll('.save-state')].every((e) => e.textContent.startsWith('Saved')), null, { timeout: 15000 })

// ── The old version: a long note with an honorific, and a book ──
let app = await electron.launch({ executablePath: oldExe, env })
let page = await app.firstWindow()
console.log('  old version', await app.evaluate(({ app: a }) => a.getVersion()))
await passWelcome(page)
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content', { timeout: 15000 })
await page.keyboard.press('Escape')
await page.locator('.note-content').click()
await page.keyboard.type('Imam Ahmad ')
await page.keyboard.press('Alt+1')
await page.keyboard.press('Enter')
for (let i = 0; i < 90; i++) {
  await page.keyboard.insertText(`Line ${i} written in the old version.`)
  await page.keyboard.press('Enter')
}
await page.waitForTimeout(2500)
await saved(page)
const oldText = await page.locator('.note-content').textContent()
const oldPage = await page.locator('.page-sheet').first().evaluate((e) => [e.offsetWidth, e.offsetHeight])
const oldFont = await page.locator('.note-content').evaluate((e) => getComputedStyle(e).fontFamily)
// Notes from 1.0 have page numbers in the footer; from 1.1.1 on, new notes start without them.
const oldFooters = await page.locator('.hf-zone.footer .hf-text').allInnerTexts()
await stubOpenDialog(app, [samplePdf])
await page.keyboard.press('Control+o')
await page.waitForSelector('.tree-row:has-text("sample-book")', { timeout: 15000 })
await page.waitForTimeout(1500)
await app.close()

// ── The new version opens it ──
app = await electron.launch({ executablePath: newExe, env })
page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
console.log('  new version', await app.evaluate(({ app: a }) => a.getVersion()))
await page.waitForSelector('.tree-row:has-text("Untitled note")', { timeout: 20000 })
check('the library opens without the welcome appearing again', (await page.locator('.onboarding').count()) === 0)
check('the imported book is still there', (await page.locator('.tree-row:has-text("sample-book")').count()) === 1)
await page.locator('.tree-row:has-text("Untitled note")').first().click()
await page.waitForSelector('.note-pane:visible .note-content')
await page.waitForTimeout(3000)
const newText = await page.locator('.note-pane:visible .note-content').textContent()
check('the text is unchanged, including the honorific', newText === oldText, `${oldText.length} / ${newText.length}`)
const newPage = await page.locator('.note-pane:visible .page-sheet').first().evaluate((e) => [e.offsetWidth, e.offsetHeight])
check('the note keeps its page size', Math.abs(newPage[0] / newPage[1] - oldPage[0] / oldPage[1]) < 0.01, `${oldPage} → ${newPage}`)
const newFont = await page.locator('.note-pane:visible .note-content').evaluate((e) => getComputedStyle(e).fontFamily)
check('the note keeps its font', newFont === oldFont, `${oldFont} → ${newFont}`)
const sheets = await page.locator('.note-pane:visible .page-sheet').count()
check('every page is visible', sheets >= 2, String(sheets))
const footers = await page.locator('.note-pane:visible .hf-zone.footer .hf-text').allInnerTexts()
const hadNumbers = oldFooters.some((footer) => footer.trim() === '1')
check(hadNumbers ? 'page numbers are still shown' : 'no page numbers appear that the note did not have', hadNumbers ? footers.length === sheets && footers[1]?.trim() === '2' : footers.every((footer) => !footer.trim()), JSON.stringify({ oldFooters, footers }))
const pdf = join(outDir, 'upgrade.pdf')
rmSync(pdf, { force: true })
await stubSaveDialog(app, pdf)
await fileMenu(page, 'Download', 'PDF document')
await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Saved to')), null, { timeout: 90000, polling: 200 })
const pdfPages = (readFileSync(pdf, 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
check('the PDF has every page', pdfPages === sheets, `${pdfPages} / ${sheets}`)
await page.locator('.note-pane:visible .note-content p').first().click()
await page.keyboard.press('End')
await page.keyboard.type(' edited in the new version')
await page.waitForTimeout(2500)
await saved(page)
const notes = join(dataDir, 'Library', 'notes')
const notesDir = existsSync(notes) ? notes : join(dataDir, 'notes')
const file = readdirSync(notesDir).find((name) => name.endsWith('.json'))
const stored = JSON.parse(readFileSync(join(notesDir, file), 'utf8'))
check('the edited note is saved in the new format', stored.schemaVersion === 2 && statSync(join(notesDir, file)).size > 1000, String(stored.schemaVersion))
check('no errors in the interface', errors.length === 0, errors.join(' | '))
await shot(page, '95-upgraded')
await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
