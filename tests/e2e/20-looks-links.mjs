// Athar 1.5: colours (with a custom one), the Classic and Ripple looks, page colour, links to headings, unlabelled
// page breaks, undoable margins and the opening and closing animations.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { check, failureCount, fileMenu, launch, outDir, setStyle, shot, stubSaveDialog } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'looks-data') })
const html = page.locator('html')
// Theme changes cross-fade, so the new look lands a moment after the click.
const becomes = (key, value) => page.waitForFunction(([k, v]) => document.documentElement.dataset[k] === v, [key, value], { timeout: 3000 }).then(() => true, () => false)

// ── The introduction: no language picker (it follows the computer), eight colours with a custom one, then Classic or Ripple ──
await page.waitForSelector('.onboarding', { timeout: 20000 })
check('the introduction has five steps', (await page.locator('.onboarding .dots span').count()) === 5)
check('the introduction has no language picker', (await page.locator('.onboarding select').count()) === 0)
await page.click('.onboarding .btn.primary')
check('Continue slides the next step in from the side', (await page.evaluate(() => getComputedStyle(document.querySelector('.ob-step')).animationName)) === 'athar-step-from-right')
for (let step = 1; step < 3; step++) await page.click('.onboarding .btn.primary')
await page.waitForSelector('.theme-choice.colours')
const colourNames = (await page.locator('.theme-choice.colours .theme-card').allInnerTexts()).map((text) => text.trim())
check('eight colours are offered, cherry blossom replaced by Custom', colourNames.length === 8 && colourNames.at(-1) === 'Custom' && !colourNames.includes('Cherry blossom'), colourNames.join('|'))
await page.locator('.theme-choice.colours .theme-card', { hasText: 'Custom' }).click()
check('choosing Custom applies it', await becomes('accent', 'custom'))
await page.waitForSelector('.wheel-popover .colour-wheel .wheel')
// A press while the window is still cross-fading to the new colour must not close the wheel.
await page.mouse.click(5, 450)
check('the wheel stays open through the colour cross-fade', (await page.locator('.wheel-popover').count()) === 1)
await page.waitForTimeout(450)
// Press on the wheel and drag round it: the colour follows the pointer and the wheel stays open.
const wheel = await page.locator('.colour-wheel .wheel').boundingBox()
const accentNow = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
const cx = wheel.x + wheel.width / 2
const cy = wheel.y + wheel.height / 2
await page.mouse.move(cx, cy - wheel.height * 0.42)
await page.mouse.down()
const first = await accentNow()
await page.mouse.move(cx + wheel.width * 0.42, cy, { steps: 8 })
const middle = await accentNow()
await page.mouse.move(cx, cy + wheel.height * 0.42, { steps: 8 })
const last = await accentNow()
await page.mouse.up()
check('dragging round the wheel recolours as it goes', new Set([first, middle, last]).size === 3, [first, middle, last].join(' → '))
check('the wheel stays open while dragging', (await page.locator('.wheel-popover').count()) === 1)
await page.waitForTimeout(300)
await shot(page, '50-intro-custom-colour')
await page.keyboard.press('Escape')
await page.click('.onboarding .btn.primary')
await page.waitForSelector('.look-card')
check('Classic, Ripple and Galaxy are offered', (await page.locator('.look-card').allInnerTexts()).map((text) => text.trim()).join('|') === 'Classic|Ripple|Galaxy' && (await html.getAttribute('data-look')) === 'classic')
await page.locator('.look-card', { hasText: 'Ripple' }).click()
check('choosing Ripple applies it', await becomes('look', 'ripple'))
// The light and rings are drawn on one small canvas, not huge animated layers (which made Chromium drop parts of
// the window on a high-resolution screen).
const backdrop = () => page.evaluate(() => {
  const canvas = document.querySelector('.onboarding canvas.ripple-rings')
  if (!canvas) return null
  // It is drawn by the graphics card: copy it within a frame, just after the app has drawn it.
  return new Promise((done) => requestAnimationFrame(() => {
    const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')
    copy.drawImage(canvas, 0, 0)
    const data = copy.getImageData(0, 0, canvas.width, canvas.height).data
    let sum = 0
    for (let i = 3; i < data.length; i += 4 * 97) sum += data[i]
    done({ width: canvas.width, shown: Math.round(canvas.getBoundingClientRect().width * devicePixelRatio), sum })
  }))
})
const lightA = await backdrop()
await page.waitForTimeout(600)
const lightB = await backdrop()
check('slow rings and light are drawn behind the introduction, at the screen’s full resolution', !!lightA && lightA.sum > 0 && lightA.width === lightA.shown, JSON.stringify(lightA))
check('…and keep moving', !!lightB && lightB.sum !== lightA.sum, JSON.stringify([lightA?.sum, lightB?.sum]))
check('no huge animated layers behind the introduction', await page.evaluate(() => getComputedStyle(document.querySelector('.onboarding'), '::before').display === 'none'))
await page.mouse.click(300, 200)
check('a click ripples in Ripple', (await page.locator('.click-ripples .click-ripple').count()) >= 1)
check('a click on the introduction leaves no box the ripple cannot cross', (await page.evaluate(() => document.querySelector('.click-ripples').style.clipPath)) === '')
// The card must stay exactly where it is while the rings and the light move behind it.
await page.waitForTimeout(800)
const cardTops = await page.evaluate(() => new Promise((resolve) => {
  const seen = new Set()
  const start = performance.now()
  const tick = (now) => {
    seen.add(Math.round(document.querySelector('.onboarding .card').getBoundingClientRect().top))
    if (now - start < 1500) requestAnimationFrame(tick)
    else resolve([...seen])
  }
  requestAnimationFrame(tick)
}))
const introScroll = await page.evaluate(() => [document.querySelector('.onboarding').scrollTop, document.querySelector('.onboarding').scrollLeft])
check('the introduction card holds still in Ripple', cardTops.length === 1 && introScroll[0] === 0 && introScroll[1] === 0, `tops ${cardTops.join(',')}, scroll ${introScroll}`)
await shot(page, '51-intro-ripple')
await page.click('.onboarding .btn.primary')
await page.waitForSelector('.onboarding', { state: 'detached' })
await page.waitForTimeout(500)
await shot(page, '52-welcome-ripple-custom')
// Dragging the library's edge resizes the Welcome screen's canvas every frame, and a resize wipes a canvas: it must
// be drawn again before the frame is shown, or blank frames flash. This observer runs after the app's own, just
// before the frame is shown, so it sees what would be on screen.
await page.evaluate(() => {
  const canvas = document.querySelector('.app-body > canvas.ripple-rings')
  const copy = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  Object.assign(copy.canvas, { width: 160, height: 100 })
  window.__ringFrames = { seen: 0, blank: 0 }
  const look = () => {
    if (!canvas.isConnected || window.__ringFrames.stop) return
    requestAnimationFrame(look)
    copy.clearRect(0, 0, 160, 100)
    copy.drawImage(canvas, 0, 0, 160, 100)
    const data = copy.getImageData(0, 0, 160, 100).data
    let sum = 0
    for (let i = 3; i < data.length; i += 4 * 97) sum += data[i]
    window.__ringFrames.seen++
    if (sum === 0) window.__ringFrames.blank++
  }
  requestAnimationFrame(look)
})
{
  const edge = await page.locator('.sidebar-resizer').boundingBox()
  const x = edge.x + edge.width / 2
  const y = edge.y + edge.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 160, y, { steps: 20 })
  await page.mouse.move(x - 60, y, { steps: 20 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  const frames = await page.evaluate(() => Object.assign(window.__ringFrames, { stop: true }))
  check('dragging the library edge in Ripple never shows a blank background', frames.seen > 5 && frames.blank === 0, JSON.stringify(frames))
  await page.locator('.sidebar-resizer').dblclick()
  await page.waitForTimeout(500)
}

// ── Settings: the colour chips (with the custom colour's wheel) and the look ──
await page.keyboard.press('Control+,')
await page.waitForSelector('.accent-picker')
check('Settings offers all eight colours', (await page.locator('.accent-chip').count()) === 8)
await page.locator('.accent-chip', { hasText: 'Custom' }).click()
check('the Custom chip opens the colour wheel', await page.waitForSelector('.wheel-popover .colour-wheel', { timeout: 3000 }).then(() => true, () => false))
await page.keyboard.press('Escape')
await page.locator('.accent-chip', { hasText: 'Lavender' }).click()
check('Settings changes the colour', await becomes('accent', 'lavender'))
await page.waitForTimeout(400)
await shot(page, '53-settings-colours')
await page.keyboard.press('Escape')
check('a closing dialog fades away rather than vanishing', (await page.locator('.dialog-slot.closing').count()) === 1)
await page.waitForSelector('.dialog-slot', { state: 'detached' })

// ── The library's edge: no line, and a double-click returns it to its first width ──
const edge = await page.evaluate(() => {
  const shell = document.querySelector('.sidebar-shell').getBoundingClientRect()
  const dock = document.querySelector('.athar-dock').getBoundingClientRect()
  return { gap: Math.round(dock.left - shell.right), background: getComputedStyle(document.querySelector('.sidebar-resizer')).backgroundColor }
})
check('nothing shows between the library and the pages', edge.gap === 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(edge.background), JSON.stringify(edge))
const resizer = await page.locator('.sidebar-resizer').boundingBox()
await page.mouse.move(resizer.x + 4, resizer.y + 300)
await page.mouse.down()
await page.mouse.move(resizer.x + 140, resizer.y + 300, { steps: 6 })
await page.mouse.up()
const widened = await page.evaluate(() => document.querySelector('.sidebar-shell').getBoundingClientRect().width)
const moved = await page.locator('.sidebar-resizer').boundingBox()
await page.mouse.dblclick(moved.x + 4, moved.y + 300)
await page.waitForTimeout(120)
const gliding = await page.evaluate(() => document.querySelector('.sidebar-shell').getBoundingClientRect().width)
await page.waitForTimeout(500)
const reset = await page.evaluate(() => document.querySelector('.sidebar-shell').getBoundingClientRect().width)
check('double-clicking the edge glides the library back to its first width', widened > 380 && gliding < widened && gliding > 280 && Math.round(reset) === 280, `${widened} → ${gliding} → ${reset}`)

// ── A note with headings ──
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
check('a newly opened note rises into place', (await page.evaluate(() => getComputedStyle(document.querySelector('.note-scroll > .note-zoom')).animationName)) === 'athar-doc-open')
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
// The new colour fades in.
await page.waitForTimeout(400)
const paper = await page.evaluate(() => getComputedStyle(document.querySelector('.page-sheet')).backgroundColor)
check('the page colour button colours the pages', paper === 'rgb(251, 247, 238)', paper)
await page.waitForTimeout(400)
await shot(page, '55-page-colour-lavender-ripple')
const docxPath = join(outDir, 'page-colour.docx')
await stubSaveDialog(app, docxPath)
await fileMenu(page, 'Download', 'Microsoft Word')
await page.waitForFunction((name) => [...document.querySelectorAll('.toast')].some((toast) => toast.textContent.includes(name)), 'page-colour.docx', { timeout: 30000 })
const documentXml = strFromU8(unzipSync(readFileSync(docxPath))['word/document.xml'])
check('the Word file keeps the page colour', documentXml.includes('w:background w:color="FBF7EE"'), documentXml.match(/<w:background[^>]*>/)?.[0] ?? 'none')

// ── Undo takes back page changes as well as text, in order (as in Google Docs) ──
const pagePaper = () => page.evaluate(() => getComputedStyle(document.querySelector('.page-sheet')).backgroundColor)
const marginLeft = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.page-stack')).getPropertyValue('--pg-ml')))
const startMargin = await marginLeft()
const handle = page.locator('.ruler-handle.margin').first()
const grip = await handle.boundingBox()
await page.mouse.move(grip.x + 6, grip.y + grip.height / 2)
await page.mouse.down()
await page.mouse.move(grip.x + 6 + 48, grip.y + grip.height / 2, { steps: 6 })
const guide = await page.evaluate(() => ({ line: !!document.querySelector('.ruler-guide-line'), label: document.querySelector('.ruler-guide-label')?.textContent ?? '' }))
check('dragging a margin shows a guide line and its value, as in Google Docs', guide.line && /^Left margin: \d\.\d\d$/.test(guide.label), JSON.stringify(guide))
await shot(page, '57-ruler-guide')
await page.mouse.up()
await page.waitForTimeout(300)
const widerMargin = await marginLeft()
await page.locator('.note-content p', { hasText: 'Body text.' }).click()
await page.keyboard.press('End')
await page.keyboard.type(' More.')
await page.keyboard.press('Control+z')
await page.waitForTimeout(150)
const afterTextUndo = { text: await page.locator('.note-content p', { hasText: 'Body text.' }).innerText(), margin: await marginLeft() }
await page.keyboard.press('Control+z')
await page.waitForTimeout(250)
const afterMarginUndo = await marginLeft()
await page.keyboard.press('Control+z')
// The colour fades back.
await page.waitForTimeout(450)
const afterColourUndo = await pagePaper()
check('Ctrl+Z undoes the typing first, keeping the margin', afterTextUndo.text === 'Body text.' && afterTextUndo.margin === widerMargin, JSON.stringify(afterTextUndo))
check('then the margin change', widerMargin > startMargin + 30 && afterMarginUndo === startMargin, `${startMargin} → ${widerMargin} → ${afterMarginUndo}`)
check('then the page colour', afterColourUndo === 'rgb(255, 255, 255)', afterColourUndo)
await page.keyboard.press('Control+y')
await page.keyboard.press('Control+y')
await page.waitForTimeout(450)
check('Ctrl+Y redoes them', (await pagePaper()) === 'rgb(251, 247, 238)' && (await marginLeft()) === widerMargin)

// ── Closing a tab: it narrows away and the document fades, then it is gone ──
const tabsBefore = await page.locator('.doc-tab').count()
if (tabsBefore < 2) {
  await page.keyboard.press('Control+n')
  await page.waitForFunction((count) => document.querySelectorAll('.doc-tab').length > count, tabsBefore)
}
const closing = page.locator('.dv-tab').last()
await closing.hover()
await closing.locator('.icon-btn.close').click()
const midClose = await page.evaluate(() => ({ tab: document.querySelectorAll('.dv-tab.tab-closing').length, panel: document.querySelectorAll('.dock-panel.panel-closing').length }))
await page.waitForTimeout(450)
const tabsAfter = await page.locator('.doc-tab').count()
check('a closing tab narrows away and its document fades', midClose.tab === 1 && midClose.panel === 1, JSON.stringify(midClose))
check('then the tab is closed', tabsAfter === Math.max(tabsBefore, 2) - 1, `${tabsBefore} → ${tabsAfter}`)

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
check('Classic does not ripple', (await page.locator('.click-ripple').count()) === 0)

// ── Choosing another note leaves the name of the one before it perfectly still, in every look ──
await page.evaluate(async () => {
  for (const name of ['Still one', 'Still two']) await window.athar.api.createNote(null, name, null)
})
for (const look of ['classic', 'ripple', 'galaxy']) {
  await page.evaluate(async (look) => window.athar.api.saveSettings({ ...(await window.athar.api.getSettings()), look }), look)
  await page.reload()
  const row = (name) => page.locator('.tree-row', { hasText: name }).first()
  await row('Still one').click()
  await page.waitForTimeout(900)
  await page.evaluate(() => {
    const name = [...document.querySelectorAll('.tree-row .name')].find((element) => element.textContent === 'Still one')
    const places = (window.namePlaces = new Set())
    const until = performance.now() + 700
    const watch = () => {
      const box = name.getBoundingClientRect()
      places.add(`${box.x.toFixed(1)},${box.y.toFixed(1)}`)
      if (performance.now() < until) requestAnimationFrame(watch)
    }
    watch()
  })
  await row('Still two').click()
  await page.waitForTimeout(800)
  const places = await page.evaluate(() => [...window.namePlaces])
  check(`${look}: the name of the note before stays still`, places.length === 1 && (await row('Still two').getAttribute('class')).includes('selected'), places.slice(0, 4).join(' '))
}

await app.close()
process.exit(failureCount() ? 1 : 0)
