import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { check, failureCount, launch, outDir, passWelcome, shot, stubSaveDialog, textOutsidePages } from './harness.mjs'

const paragraph = 'The student of knowledge strives against his own self to attain sincerity, and he reads, memorises, ponders over the meanings and acts upon what he has learnt according to the way of the early scholars. '
let { app, page, dataDir } = await launch()
await passWelcome(page)
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await page.locator('.note-content').click()

await page.selectOption('select[title="Paragraph style"]', 'h1')
await page.keyboard.insertText('A LONG NOTE')
await page.keyboard.press('Enter')
for (let i = 1; i <= 34; i++) {
  if (i % 6 === 0) {
    await page.selectOption('select[title="Paragraph style"]', 'h2')
    await page.keyboard.insertText(`Section ${i / 6}`)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.insertText(`${i}. ${paragraph.repeat(i % 3 === 0 ? 4 : 2)}`)
  if (i % 4 === 0) {
    await page.keyboard.press('Control+Alt+f')
    await page.keyboard.insertText(`Footnote for paragraph ${i} — رحمه الله`)
    await page.keyboard.press('Enter')
  }
  if (i % 10 === 0) {
    await page.keyboard.press('Enter')
    await page.keyboard.insertText('وَمَا خَلَقْتُ ٱلْجِنَّ وَٱلْإِنسَ إِلَّا لِيَعْبُدُونِ — الحمد لله رب العالمين والصلاة والسلام على نبينا محمد وعلى آله وصحبه أجمعين')
  }
  await page.keyboard.press('Enter')
}
await page.waitForTimeout(2500)

const layout = await textOutsidePages(page)
console.log('  layout:', JSON.stringify(layout))
check('note spans several pages', layout.pages >= 4, `pages=${layout.pages}`)
check('no text falls in margins or between pages', layout.outside === 0, `${layout.outside} of ${layout.total} boxes`)
const numbers = await page.evaluate(() => [...document.querySelectorAll('.note-content .fn')].map((fn) => getComputedStyle(fn).getPropertyValue('--fn-num').replace(/"/g, '')))
console.log('  footnote numbers:', numbers.join(' '))
check('footnotes exist on the pages', numbers.length === 8)
check('footnote numbering restarts per page', numbers.filter((n) => n === '1').length >= 2)
await shot(page, '20-pagination')
await page.evaluate(() => document.querySelector('.note-scroll').scrollTo(0, 880))
await page.waitForTimeout(400)
await shot(page, '21-page-boundary')

// Export to PDF
const pdfPath = join(outDir, 'export-test.pdf')
await stubSaveDialog(app, pdfPath)
await page.click('button[title="Export"]')
await page.click('.menu-item:has-text("Export as PDF")')
await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Exported to')), null, { timeout: 90000 })
check('PDF file written', existsSync(pdfPath) && statSync(pdfPath).size > 20000, existsSync(pdfPath) ? `${statSync(pdfPath).size} bytes` : 'missing')

// DOCX and Markdown
const docxPath = join(outDir, 'export-test.docx')
await stubSaveDialog(app, docxPath)
await page.click('button[title="Export"]')
await page.click('.menu-item:has-text("Word document")')
await page.waitForFunction((name) => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes(name)), 'export-test.docx', { timeout: 30000 })
check('DOCX file written', existsSync(docxPath) && statSync(docxPath).size > 5000)
const mdPath = join(outDir, 'export-test.md')
await stubSaveDialog(app, mdPath)
await page.click('button[title="Export"]')
await page.click('.menu-item:has-text("Markdown")')
await page.waitForFunction((name) => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes(name)), 'export-test.md', { timeout: 30000 })
check('Markdown file written', existsSync(mdPath) && statSync(mdPath).size > 2000)

// Persistence across a restart
await page.waitForFunction(() => document.querySelector('.save-state')?.textContent === 'Saved', null, { timeout: 8000 })
const before = await page.locator('.note-content').innerText()
await app.close()
;({ app, page } = await launch({ fresh: false, dataDir }))
await page.waitForSelector('.note-content', { timeout: 20000 })
await page.waitForTimeout(2000)
check('welcome is not shown again', (await page.locator('.onboarding').count()) === 0)
const after = await page.locator('.note-content').innerText()
check('note content identical after restart', before === after, `${before.length} vs ${after.length}`)
const again = await textOutsidePages(page)
check('pagination identical after restart', again.pages === layout.pages && again.outside === 0, JSON.stringify(again))
await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
