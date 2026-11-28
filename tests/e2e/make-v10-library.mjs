/**
 * Builds a library with a packaged Athar 1.0 so newer versions can be tested against real old files.
 *
 *   node tests/e2e/make-v10-library.mjs <Athar 1.0 Athar.exe> [output folder]
 *
 * The result contains only made-up sample text.
 */
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'
import { makeSamplePdf } from './fixtures.mjs'
import { outDir, passWelcome, stubOpenDialog } from './harness.mjs'

const [exe, target = join(outDir, 'v10-library')] = process.argv.slice(2)
if (!exe || !existsSync(exe)) {
  console.error('Pass the path of an Athar 1.0 Athar.exe')
  process.exit(2)
}
rmSync(target, { recursive: true, force: true })
const app = await electron.launch({ executablePath: exe, env: { ...process.env, ATHAR_DATA_DIR: target } })
const page = await app.firstWindow()
console.log('  made with', await app.evaluate(({ app: a }) => a.getVersion()))
await passWelcome(page)
const saved = () => page.waitForFunction(() => [...document.querySelectorAll('.save-state')].every((e) => e.textContent.startsWith('Saved')), null, { timeout: 15000 })

// A long lesson note: headings, honorifics, a footnote, a Qur'an block, a table and enough text for several pages.
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content', { timeout: 15000 })
await page.keyboard.press('Escape')
await page.locator('.note-content').click()
await page.keyboard.insertText('Lesson one: the three fundamentals')
await page.keyboard.press('Enter')
await page.keyboard.type('Shaykh Muhammad ibn Abdul-Wahhab ')
await page.keyboard.press('Alt+1')
await page.keyboard.type(' wrote this treatise.')
await page.keyboard.press('Control+Alt+f')
await page.keyboard.type('Sample footnote text.')
await page.keyboard.press('Control+Alt+f')
await page.keyboard.press('Enter')
await page.keyboard.insertText('بسم الله الرحمن الرحيم')
await page.keyboard.press('Enter')
for (let i = 1; i <= 70; i++) {
  await page.keyboard.insertText(`Point ${i}: sample sentence used to fill the pages of an older note so that it runs over several pages.`)
  await page.keyboard.press('Enter')
}
await page.waitForTimeout(2500)
await saved()

// A short second note.
await page.keyboard.press('Control+n')
await page.waitForTimeout(1200)
await page.keyboard.press('Escape')
await page.locator('.note-pane:visible .note-content').click()
await page.keyboard.insertText('A short note with one line.')
await page.waitForTimeout(2500)
await saved()

// A book.
await stubOpenDialog(app, [await makeSamplePdf(join(outDir, 'sample-book.pdf'), 6)])
await page.keyboard.press('Control+o')
await page.waitForSelector('.tree-row:has-text("sample-book")', { timeout: 15000 })
await page.waitForTimeout(1500)
await app.close()
console.log(`  library written to ${target}`)
