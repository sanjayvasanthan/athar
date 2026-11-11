import { check, failureCount, launch, passWelcome, shot, textOutsidePages } from './harness.mjs'

const { app, page } = await launch()
await passWelcome(page)

// ── Custom templates: create from a note, edit, use, delete ──
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.locator('.note-content').click()
await page.selectOption('select[title="Paragraph style"]', 'h1')
await page.keyboard.type('MY CLASS NOTES')
await page.keyboard.press('Enter')
await page.keyboard.type('Teacher: ')
await page.click('button[title="Export"]')
await page.click('.menu-item:has-text("Save as template")')
await page.fill('.dialog input', 'Weekly dars')
await page.click('.dialog .btn.primary')
await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes('Template “Weekly dars” saved')), null, { timeout: 10000 })
check('note saved as a custom template', true)

await page.click('.sidebar-head button[title^="New note from template"]')
await page.click('.template-card:has-text("Weekly dars")')
check('custom template is listed', ((await page.locator('.template-card.on .tag').textContent()) ?? '') === 'Custom')
await page.click('.dialog .btn:has-text("Edit template")')
await page.waitForSelector('.doc-tab:has-text("Template: Weekly dars")')
await page.waitForTimeout(600)
const templateEditor = page.locator('.dock-panel:visible .note-content')
await templateEditor.locator('p', { hasText: 'Teacher:' }).click()
await page.keyboard.press('End')
await page.keyboard.type('Ustādh ʿAbdullāh')
await page.waitForFunction(() => [...document.querySelectorAll('.save-state')].every((element) => element.textContent === 'Saved'), null, { timeout: 8000 })
check('custom template can be edited', true)
await page.locator('.doc-tab', { hasText: 'Template: Weekly dars' }).locator('.close').click()

await page.click('.sidebar-head button[title^="New note from template"]')
await page.click('.template-card:has-text("Weekly dars")')
await page.fill('.dialog input[placeholder]', 'Dars 1')
await page.click('.dialog .btn.primary')
await page.waitForSelector('.doc-tab:has-text("Dars 1")')
await page.keyboard.press('Escape')
await page.waitForTimeout(700)
const created = await page.locator('.dock-panel:visible .note-content').innerText()
check('new note starts from the edited template', created.includes('MY CLASS NOTES') && created.includes('Ustādh ʿAbdullāh'), created.slice(0, 80))

await page.click('.sidebar-head button[title^="New note from template"]')
await page.click('.template-card:has-text("Weekly dars")')
await page.click('.dialog .btn:has-text("Delete")')
await page.click('.dialog .btn.danger')
await page.waitForTimeout(500)
check('custom template deleted', (await page.locator('.template-card:has-text("Weekly dars")').count()) === 0)
check('built-in templates cannot be deleted', (await page.locator('.dialog .btn:has-text("Delete")').count()) === 0)
await page.keyboard.press('Escape')

// ── A large note: about 40 pages of mixed Arabic and English ──
const english = 'Knowledge is not merely what is memorised; knowledge is that which benefits. The scholars of the Salaf would travel for months to hear a single narration, and they would act upon what they learnt before seeking more. '
const arabic = 'قال الإمام الشافعي رحمه الله: العلم ما نفع، ليس العلم ما حُفظ. وقال الإمام أحمد رحمه الله: الناس إلى العلم أحوج منهم إلى الطعام والشراب. '
const editor = page.locator('.dock-panel:visible .note-content')
await editor.click()
await page.keyboard.press('Control+End')
const started = Date.now()
for (let i = 1; i <= 170; i++) {
  await page.keyboard.insertText(i % 5 === 0 ? arabic.repeat(3) : `${i}. ${english.repeat(3)}`)
  await page.keyboard.press('Enter')
}
const buildSeconds = (Date.now() - started) / 1000
await page.waitForTimeout(3000)
const layout = await textOutsidePages(page)
console.log(`  large note: ${layout.pages} pages, ${layout.total} text boxes, built in ${buildSeconds.toFixed(1)} s`)
check('large note paginates across many pages', layout.pages >= 30, `${layout.pages} pages`)
check('large note has no text outside page areas', layout.outside === 0, `${layout.outside} boxes`)

// Typing responsiveness at the very start of the large note (worst case: everything after it reflows)
await page.keyboard.press('Control+Home')
await page.waitForTimeout(500)
const typed = 'typing at the top of a long document '
const before = Date.now()
await page.keyboard.type(typed)
await page.waitForFunction((text) => [...document.querySelectorAll('.note-content h1')].some((heading) => heading.textContent.includes(text.trim())), typed, { timeout: 20000 })
const perKey = (Date.now() - before) / typed.length
console.log(`  typing in a ${layout.pages}-page note: ${perKey.toFixed(0)} ms per keystroke (including test-driver overhead)`)
check('typing stays responsive in a large note', perKey < 120, `${perKey.toFixed(0)} ms per key`)
await page.waitForTimeout(2500)
const after = await textOutsidePages(page)
check('layout is still correct after editing the large note', after.outside === 0 && after.pages >= 30, JSON.stringify(after))
await shot(page, '70-large-note')

await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
