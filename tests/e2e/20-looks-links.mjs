// Athar 1.5: colours, the Classic and Water looks, page colour, links to headings and unlabelled page breaks.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { check, failureCount, fileMenu, launch, outDir, setStyle, shot, stubSaveDialog } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'looks-data') })
const html = page.locator('html')
// Theme changes cross-fade, so the new look lands a moment after the click.
const becomes = (key, value) => page.waitForFunction(([k, v]) => document.documentElement.dataset[k] === v, [key, value], { timeout: 3000 }).then(() => true, () => false)

// ── The introduction: eight colours, then Classic or Water ──
await page.waitForSelector('.onboarding', { timeout: 20000 })
check('the introduction has five steps', (await page.locator('.onboarding .dots span').count()) === 5)
for (let step = 0; step < 3; step++) await page.click('.onboarding .btn.primary')
await page.waitForSelector('.theme-choice.colours')
check('all eight colours are offered', (await page.locator('.theme-choice.colours .theme-card').count()) === 8)
await page.locator('.theme-choice.colours .theme-card', { hasText: 'Cherry blossom' }).click()
check('choosing a colour applies it at once', await becomes('accent', 'cherry'))
await page.waitForTimeout(400)
await shot(page, '50-intro-colours')
await page.click('.onboarding .btn.primary')
await page.waitForSelector('.look-card')
check('Classic and Water are offered', (await page.locator('.look-card').count()) === 2 && (await html.getAttribute('data-look')) === 'classic')
await page.locator('.look-card', { hasText: 'Water' }).click()
check('choosing Water applies it', await page.waitForFunction(() => document.documentElement.dataset.look === 'water', null, { timeout: 3000 }).then(() => true, () => false))
await page.mouse.click(300, 200)
check('a click ripples in Water', (await page.locator('.water-ripples .water-ripple').count()) >= 1)
await page.waitForTimeout(250)
await shot(page, '51-intro-water')
await page.click('.onboarding .btn.primary')
await page.waitForSelector('.onboarding', { state: 'detached' })
await page.waitForTimeout(500)
await shot(page, '52-welcome-water-cherry')

// ── Settings: the colour chips and the look ──
await page.keyboard.press('Control+,')
await page.waitForSelector('.accent-picker')
check('Settings offers all eight colours', (await page.locator('.accent-chip').count()) === 8)
await page.locator('.accent-chip', { hasText: 'Lavender' }).click()
check('Settings changes the colour', await becomes('accent', 'lavender'))
await page.waitForTimeout(400)
await shot(page, '53-settings-colours')
await page.keyboard.press('Escape')

// ── A note with headings ──
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.locator('.note-content').click()
await setStyle(page, 'h2')
await page.keyboard.type('Introduction')
await page.keyboard.press('Enter')
await page.keyboard.type('See the chapter on Tawhid.')
await page.keyboard.press('Enter')
for (let line = 0; line < 4; line++) await page.keyboard.press('Control+Enter')
await setStyle(page, 'h2')
await page.keyboard.type('The Chapter on Tawhid')
await page.keyboard.press('Enter')
await page.keyboard.type('Body text.')

// Page breaks carry no label until selected.
const breakLabel = await page.evaluate(() => getComputedStyle(document.querySelector('.note-content .page-break'), '::after').opacity)
check('page breaks are unlabelled, like Google Docs', breakLabel === '0', breakLabel)

// ── Link to a heading in this note ──
const scrollTop = () => page.evaluate(() => document.querySelector('.note-pane:not([hidden]) .note-scroll')?.scrollTop ?? 0)
await page.locator('.note-content p', { hasText: 'See the chapter on Tawhid.' }).click()
await page.keyboard.press('End')
for (let i = 0; i < 'Tawhid.'.length; i++) await page.keyboard.press('Shift+ArrowLeft')
await page.keyboard.press('Control+k')
await page.click('.segmented button:has-text("A heading")')
await page.waitForSelector('.heading-link')
const headingNames = await page.locator('.heading-link-headings .menu-item').allTextContents()
check('the link box lists this note’s headings', headingNames.join('|') === 'Introduction|The Chapter on Tawhid', headingNames.join('|'))
await page.locator('.heading-link-headings .menu-item', { hasText: 'The Chapter on Tawhid' }).click()
await page.mouse.move(10, 890)
// The highlight fades in.
await page.waitForTimeout(600)
const chosen = await page.evaluate(() => {
  const item = document.querySelector('.heading-link-headings .menu-item.focused')
  return item ? { text: item.textContent, background: getComputedStyle(item).backgroundColor } : null
})
check('the chosen heading is highlighted', chosen?.text === 'The Chapter on Tawhid' && !/\/ 0\)$|rgba\(0, 0, 0, 0\)/.test(chosen.background), JSON.stringify(chosen))
await shot(page, '54-link-to-heading')
await page.click('.dialog .btn.primary')
const href = await page.locator('.note-content a').first().getAttribute('href')
check('the link points at the heading', !!href && href.includes('heading=The+Chapter+on+Tawhid'), href)
await page.evaluate(() => {
  const scroller = document.querySelector('.note-pane:not([hidden]) .note-scroll')
  if (scroller) scroller.scrollTop = 0
})
await page.locator('.note-content a').first().click({ modifiers: ['Control'] })
await page.waitForTimeout(900)
const jumped = await page.evaluate(() => {
  const heading = [...document.querySelectorAll('.note-content h2, .note-content h1, .note-content h3')].find((element) => element.textContent === 'The Chapter on Tawhid')
  const pane = document.querySelector('.note-scroll')
  if (!heading || !pane) return null
  const top = heading.getBoundingClientRect().top - pane.getBoundingClientRect().top
  return top
})
check('Ctrl+click scrolls to the heading', jumped !== null && jumped >= -5 && jumped < 200 && (await scrollTop()) > 300, String(jumped))

// ── Page colour ──
await page.click('.note-pane:visible button[title="Page colour"]')
await page.locator('.page-color-menu .color-swatch').first().click()
const paper = await page.evaluate(() => getComputedStyle(document.querySelector('.page-sheet')).backgroundColor)
check('the page colour button colours the pages', paper === 'rgb(251, 247, 238)', paper)
await page.waitForTimeout(400)
await shot(page, '55-page-colour-lavender-water')
const docxPath = join(outDir, 'page-colour.docx')
await stubSaveDialog(app, docxPath)
await fileMenu(page, 'Download', 'Microsoft Word')
await page.waitForFunction((name) => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes(name)), 'page-colour.docx', { timeout: 30000 })
const documentXml = strFromU8(unzipSync(readFileSync(docxPath))['word/document.xml'])
check('the Word file keeps the page colour', documentXml.includes('w:background w:color="FBF7EE"'), documentXml.match(/<w:background[^>]*>/)?.[0] ?? 'none')

// ── Classic in another colour, dark ──
await page.keyboard.press('Control+,')
await page.waitForSelector('.accent-picker')
await page.locator('.accent-chip', { hasText: 'Red' }).click()
await page.locator('.segmented button', { hasText: 'Classic' }).click()
await page.locator('.segmented button', { hasText: 'Dark' }).click()
check('Classic, red and dark apply together', (await becomes('look', 'classic')) && (await becomes('accent', 'red')) && (await becomes('theme', 'black')))
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
await shot(page, '56-classic-red-dark')
await page.mouse.click(700, 60)
check('Classic does not ripple', (await page.locator('.water-ripple').count()) === 0)

await app.close()
process.exit(failureCount() ? 1 : 0)
