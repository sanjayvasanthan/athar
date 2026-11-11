/**
 * Checks an installed copy of Athar (not the development build).
 *
 *   node tests/e2e/07-installed.mjs "C:\path\to\Athar.exe"
 *
 * The app is pointed at a throw-away data folder, so the real library is untouched.
 */
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'
import { makeSamplePdf } from './fixtures.mjs'
import { check, failureCount, outDir, passWelcome, shot, stubOpenDialog, stubSaveDialog } from './harness.mjs'

const executablePath = process.argv[2]
if (!executablePath || !existsSync(executablePath)) {
  console.error('Pass the path to the installed Athar.exe')
  process.exit(2)
}
const dataDir = join(outDir, 'installed-data')
rmSync(dataDir, { recursive: true, force: true })
mkdirSync(dataDir, { recursive: true })
const samplePdf = await makeSamplePdf(join(outDir, 'sample-book.pdf'), 6)

const app = await electron.launch({ executablePath, env: { ...process.env, ATHAR_DATA_DIR: dataDir } })
const page = await app.firstWindow()
const errors = []
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
page.on('pageerror', (error) => errors.push(error.message))

check('runs as a packaged application', await app.evaluate(({ app: electronApp }) => electronApp.isPackaged))
check('application name is Athar', (await app.evaluate(({ app: electronApp }) => electronApp.getName())) === 'Athar')
check('version reported', /^\d+\.\d+\.\d+$/.test(await app.evaluate(({ app: electronApp }) => electronApp.getVersion())))
await passWelcome(page)
check('welcome completed in the installed app', true)

// Note editing with bundled fonts
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content', { timeout: 15000 })
await page.keyboard.press('Escape')
await page.locator('.note-content').click()
await page.keyboard.type('Installed build: ')
await page.keyboard.insertText('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ')
await page.keyboard.press('Alt+1')
await page.waitForTimeout(1200)
const fonts = await page.evaluate(async () => {
  await document.fonts.ready
  return { poppins: document.fonts.check('16px "Poppins"'), arabic: [...document.fonts].some((font) => font.family.includes('Athar Amiri') && font.status === 'loaded') }
})
check('bundled fonts load (Poppins and Arabic)', fonts.poppins && fonts.arabic, JSON.stringify(fonts))
await page.waitForFunction(() => document.querySelector('.save-state')?.textContent === 'Saved', null, { timeout: 8000 })
check('note saved to the data folder', existsSync(join(dataDir, 'Library', 'index.json')))

// PDF export through the hidden print window
const pdfPath = join(outDir, 'installed-export.pdf')
rmSync(pdfPath, { force: true })
await stubSaveDialog(app, pdfPath)
await page.click('button[title="Export"]')
await page.click('.menu-item:has-text("Export as PDF")')
const exported = await page
  .waitForFunction(() => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes('Exported to')), null, { timeout: 90000 })
  .then(() => true, () => false)
check('PDF export works in the installed app', exported && existsSync(pdfPath) && statSync(pdfPath).size > 8000)

// PDF reading (worker, character maps and the athar-pdf protocol)
await stubOpenDialog(app, [samplePdf])
await page.click('.sidebar-head button[title^="Import PDF"]')
const rendered = await page.waitForSelector('.pdf-page canvas', { timeout: 30000 }).then(() => true, () => false)
check('imported PDF renders', rendered)
await page.waitForTimeout(1500)
check('PDF text layer available for selection', (await page.locator('.pdf-page .textLayer span').count()) > 5)
const asset = await page.evaluate(() => fetch('athar-pdf://assets/standard_fonts/LICENSE_FOXIT').then((response) => response.status, () => 0))
check('PDF engine data files are bundled', asset === 200, String(asset))
await shot(page, '60-installed')
check('no errors logged by the interface', errors.length === 0, errors.slice(0, 3).join(' | '))

await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
