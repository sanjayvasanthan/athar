// Athar 1.5: things that used to vanish or jump now go smoothly. Menus, panels and bars animate away as they close
// (a still copy is left in their place and animated, then removed), the link/table/picture tools unfold and fold,
// drawing mode swaps rows smoothly, library rows fold away, zoom eases, and the Outline and Find glide.
import { join } from 'node:path'
import { makeSamplePdf } from './fixtures.mjs'
import { check, failureCount, launch, outDir, passWelcome, shot, stubOpenDialog } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'leaving-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)

// Every element added to the page is noted with whether it is a leaving copy and whether it is animating, so a
// copy that comes and goes in a fifth of a second is still seen.
await page.evaluate(() => {
  window.__added = []
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue
        const name = typeof node.className === 'string' ? node.className : (node.className?.baseVal ?? '')
        window.__added.push({ name, leaving: node.hasAttribute('data-leaving'), animating: node.getAnimations().length > 0 })
      }
    }
  }).observe(document.body, { childList: true, subtree: true })
})
const reset = () => page.evaluate(() => (window.__added = []))
/** Whether a copy of something with this class was left animating away since the last reset. */
const leftBehind = (name) => page.evaluate((name) => window.__added.some((entry) => entry.leaving && entry.animating && entry.name.split(/\s+/).includes(name)), name)
const copiesNow = () => page.evaluate(() => document.querySelectorAll('[data-leaving]').length)
/** Distinct scroll positions of the note over a while: a glide passes through many, a jump only one or two. */
const scrollSteps = (selector) =>
  page.evaluate(
    (selector) =>
      new Promise((resolve) => {
        const element = document.querySelector(selector)
        const seen = new Set()
        const start = performance.now()
        const tick = (now) => {
          seen.add(Math.round(element.scrollTop))
          if (now - start < 700) requestAnimationFrame(tick)
          else resolve(seen.size)
        }
        requestAnimationFrame(tick)
      }),
    selector
  )

// ── A note ──
await page.click('.sidebar button[title^="New note"]')
await page.waitForTimeout(400)
await page.keyboard.press('Escape')
const content = page.locator('.note-pane:visible .note-content')
await content.click()
await page.keyboard.type('The first line of the note.')

// ── Menus and right-click menus lift away ──
await reset()
await page.locator('.note-pane .tb-insert').click()
await page.waitForSelector('.popover')
await page.keyboard.press('Escape')
check('a menu lifts away as it closes', await leftBehind('popover'))
await page.waitForTimeout(400)
check('…and leaves nothing behind', (await copiesNow()) === 0 && (await page.locator('.popover').count()) === 0)
await reset()
await content.click({ button: 'right' })
await page.waitForSelector('.popover')
await page.keyboard.press('Escape')
check('a right-click menu lifts away as it closes', await leftBehind('popover'))

// ── The Outline panel slides back out; Find lifts away ──
await page.waitForTimeout(300)
await reset()
await page.click('.note-pane button[title="Document outline"]')
await page.waitForSelector('.outline-panel')
await page.click('.note-pane button[title="Document outline"]')
check('the Outline slides away as it closes', await leftBehind('outline-panel'))
await reset()
await content.click()
await page.keyboard.press('Control+f')
await page.waitForSelector('.note-pane .find-bar')
await page.keyboard.press('Escape')
check('the Find bar lifts away as it closes', await leftBehind('find-bar'))

// ── The table tools unfold under the toolbar and fold away ──
await page.waitForTimeout(300)
await reset()
await content.click()
await page.keyboard.press('Control+End')
await page.keyboard.press('Enter')
await page.locator('.note-pane .tb-insert').click()
await page.locator('.table-grid-picker .cell').nth(1).click()
await page.waitForSelector('.toolbar.secondary.context')
check('the table tools unfold as the cursor goes into a table', await page.evaluate(() => window.__added.some((entry) => entry.name.includes('context') && entry.animating)))
await page.waitForTimeout(300)
await reset()
await page.locator('.note-pane:visible .note-content p').first().click()
await page.waitForSelector('.toolbar.secondary.context', { state: 'detached' })
check('…and fold away as it leaves', await leftBehind('context'))

// ── Drawing mode: the rows swap smoothly ──
await page.waitForTimeout(300)
await reset()
await page.keyboard.press('Control+d')
await page.waitForSelector('.toolbar.secondary.tb-swap-in:not(.islamic-row)')
check('the drawing tools drop in where the study tools were', (await page.evaluate(() => getComputedStyle(document.querySelector('.toolbar.secondary.tb-swap-in')).animationName)) === 'athar-drop-in')
check('…while the study tools fade over them', await leftBehind('islamic-row'))
await page.click('.note-pane button:has-text("Done drawing")')
await page.waitForSelector('.islamic-row.tb-swap-in')
check('…and back again', (await page.evaluate(() => getComputedStyle(document.querySelector('.islamic-row')).animationName)) === 'athar-drop-in')

// ── Zoom eases; the page colour fades ──
await page.waitForTimeout(300)
await page.click('.note-pane button[title^="Zoom in"]')
check('zooming in eases into place', await page.evaluate(() => document.querySelector('.note-pane .note-zoom').getAnimations().length > 0))
await page.waitForTimeout(400)
await page.click('.note-pane button[title^="Reset to fit"]')
await page.waitForTimeout(400)
check('a new page colour fades in', (await page.evaluate(() => getComputedStyle(document.querySelector('.page-sheet')).transitionProperty)).includes('background-color'))

// ── The Outline and Find glide instead of jumping ──
await content.click()
await page.keyboard.press('Control+End')
for (let i = 0; i < 70; i++) {
  await page.keyboard.insertText(`Filler line ${i}.`)
  await page.keyboard.press('Enter')
}
await page.keyboard.type('# Far heading')
await page.keyboard.press('Enter')
await page.keyboard.insertText('The needle is here.')
await page.evaluate(() => document.querySelector('.note-pane .note-scroll').scrollTo({ top: 0 }))
await page.waitForTimeout(200)
await page.click('.note-pane button[title="Document outline"]')
await page.locator('.outline-item', { hasText: 'Far heading' }).click()
const outlineSteps = await scrollSteps('.note-pane .note-scroll')
check('choosing a heading in the Outline glides to it', outlineSteps >= 4, `${outlineSteps} positions`)
check('…and lands on it', await page.evaluate(() => {
  const heading = [...document.querySelectorAll('.note-content h1')].find((element) => element.textContent.includes('Far heading'))
  const box = document.querySelector('.note-pane .note-scroll').getBoundingClientRect()
  const top = heading.getBoundingClientRect().top
  return top >= box.top - 2 && top < box.top + box.height / 2
}))
await page.click('.note-pane button[title="Document outline"]')
await page.evaluate(() => document.querySelector('.note-pane .note-scroll').scrollTo({ top: 0 }))
await page.waitForTimeout(200)
await page.locator('.note-pane:visible .note-content p').first().click()
await page.keyboard.press('Control+Home')
await page.keyboard.press('Control+f')
await page.waitForSelector('.note-pane .find-bar')
await page.waitForFunction(() => document.activeElement?.closest('.find-bar'))
await page.keyboard.type('needle')
const findSteps = await scrollSteps('.note-pane .note-scroll')
check('Find glides to a match out of sight', findSteps >= 4, `${findSteps} positions`)
await page.keyboard.press('Escape')

// ── The library: renaming, favourites, deleting and closing a folder ──
await page.waitForTimeout(300)
const row = page.locator('.tree-row').first()
const menuItem = async (target, label) => {
  await target.click({ button: 'right' })
  await page.locator('.popover .menu-item', { hasText: label }).first().click()
}
await menuItem(row, 'Rename')
await page.waitForSelector('.tree-row input.rename')
check('the name box eases in for renaming', (await page.evaluate(() => getComputedStyle(document.querySelector('.tree-row input.rename')).animationName)) === 'athar-rename-in')
await reset()
await page.keyboard.press('Escape')
check('…and fades away over the name', await leftBehind('rename'))
await page.waitForTimeout(300)
await menuItem(row, 'Add to favourites')
await page.waitForSelector('.tree-row .pin')
check('the favourite star pops in', (await page.evaluate(() => getComputedStyle(document.querySelector('.tree-row .pin')).animationName)) === 'athar-pop-in')
await page.waitForTimeout(400)
await reset()
await menuItem(row, 'Remove from favourites')
await page.waitForSelector('.tree-row .pin', { state: 'detached' })
check('…and shrinks away', await leftBehind('pin'))

await page.waitForTimeout(300)
await page.locator('.sidebar-scroll').click({ position: { x: 100, y: 400 } })
await page.click('.sidebar-head button[title^="New folder"]')
await page.waitForSelector('.tree-row input.rename')
await page.fill('.tree-row input.rename', 'Box')
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
const folder = page.locator('.tree-row[data-kind="folder"]')
await menuItem(folder, 'New note here')
await page.waitForTimeout(500)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
const inside = () => page.evaluate(() => document.querySelectorAll('.tree-row[data-depth="1"]:not([data-leaving])').length)
check('a note is made inside the folder', (await inside()) === 1)
await reset()
await folder.click()
await page.waitForTimeout(50)
check('closing a folder folds its contents away', (await inside()) === 0 && (await leftBehind('tree-row')))
await page.waitForTimeout(400)
check('…and leaves nothing behind', (await copiesNow()) === 0)
await folder.click()
await page.waitForTimeout(400)
await reset()
await menuItem(page.locator('.tree-row[data-depth="1"]'), 'Delete')
if (await page.locator('.dialog .btn.danger').count()) await page.locator('.dialog .btn.danger').click()
await page.waitForFunction(() => document.querySelectorAll('.tree-row[data-depth="1"]:not([data-leaving])').length === 0)
check('a deleted note folds out of the library', await leftBehind('tree-row'))

// ── A PDF: the side list slides in and out, Find lifts away, zoom eases ──
const samplePdf = join(outDir, 'leaving-sample.pdf')
await makeSamplePdf(samplePdf, 6)
await stubOpenDialog(app, [samplePdf])
await page.click('.sidebar-head button[title^="Import PDF"]')
await page.waitForSelector('.pdf-pane .pdf-canvas', { timeout: 20000 })
await page.waitForTimeout(500)
await page.click('.pdf-pane button[title="Page thumbnails"]')
await page.waitForSelector('.pdf-side')
check('the PDF side list slides in', (await page.evaluate(() => getComputedStyle(document.querySelector('.pdf-side')).animationName)) === 'athar-slide-in-start')
await page.waitForTimeout(600)
await reset()
await page.click('.pdf-pane button[title="Page thumbnails"]')
check('…and slides away as it closes', await leftBehind('pdf-side'))
await page.waitForTimeout(300)
await reset()
await page.click('.pdf-pane button[title^="Search in this book"]')
await page.waitForSelector('.pdf-pane .find-bar')
await page.keyboard.press('Escape')
await page.waitForSelector('.pdf-pane .find-bar:not([data-leaving])', { state: 'detached' })
check('the PDF Find bar lifts away as it closes', await leftBehind('find-bar'))
await page.click('.pdf-pane button[title^="Zoom in"]')
check('zooming a PDF eases into place', await page.evaluate(() => [...document.querySelectorAll('.pdf-scroll > div')].some((element) => element.getAnimations().length > 0)))
await page.waitForTimeout(500)
await shot(page, '60-leaving-pdf')

check('no page errors', errors.length === 0, errors.join(' | '))
await app.close()
console.log(failureCount() ? `\n${failureCount()} check(s) failed` : '\nall leaving checks passed')
process.exit(failureCount() ? 1 : 0)
