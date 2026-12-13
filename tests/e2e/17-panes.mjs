// Panes: every way of making, moving and closing one must leave each pane showing its own document, in its own
// place, fully visible. (The documents are drawn in a layer above the panes and placed by measuring them, so
// anything that animates a pane's size or scale can leave a document stacked on another or out of sight.)
import { join } from 'node:path'
import { check, failureCount, launch, outDir, passWelcome } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'panes-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)
for (let index = 0; index < 4; index++) {
  await page.click('.sidebar button[title^="New note"]')
  await page.waitForTimeout(400)
  await page.keyboard.press('Escape')
  await page.locator('.note-pane:visible .note-content').click()
  await page.keyboard.type(`Note number ${index + 1}`)
}
await page.waitForFunction(() => document.querySelectorAll('.dv-tab').length === 4)

/** Each pane must show exactly one document, laid over that pane, with its page visible. */
const layout = () =>
  page.evaluate(() => {
    const box = (element) => {
      const r = element.getBoundingClientRect()
      return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
    }
    const near = (a, b) => Math.abs(a.x - b.x) <= 2 && Math.abs(a.y - b.y) <= 2 && Math.abs(a.w - b.w) <= 2 && Math.abs(a.h - b.h) <= 2
    const panes = [...document.querySelectorAll('.dv-groupview')].map((group) => box(group.querySelector('.dv-content-container')))
    const shown = [...document.querySelectorAll('.dv-render-overlay')].filter((overlay) => getComputedStyle(overlay).visibility !== 'hidden')
    const docs = shown.map((overlay) => {
      const page = overlay.querySelector('.page-sheet')
      const content = overlay.querySelector('.note-content')
      let faded = false
      for (let node = content; node; node = node.parentElement) if (parseFloat(getComputedStyle(node).opacity) < 0.99) faded = true
      return { box: box(overlay), page: page ? box(page) : null, text: content?.textContent.slice(0, 20), faded }
    })
    const problems = []
    if (docs.length !== panes.length) problems.push(`${panes.length} panes but ${docs.length} documents showing`)
    for (const pane of panes) if (!docs.some((doc) => near(doc.box, pane))) problems.push(`pane ${JSON.stringify(pane)} has no document over it`)
    for (const doc of docs) {
      if (!panes.some((pane) => near(doc.box, pane))) problems.push(`document "${doc.text}" at ${JSON.stringify(doc.box)} is not over any pane`)
      if (!doc.page || doc.page.w < 50 || doc.page.h < 50) problems.push(`document "${doc.text}" has no visible page`)
      else if (doc.page.x + doc.page.w < doc.box.x || doc.page.x > doc.box.x + doc.box.w) problems.push(`the page of "${doc.text}" is outside its pane`)
      if (doc.faded) problems.push(`document "${doc.text}" is faded out`)
    }
    for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) if (near(docs[i].box, docs[j].box)) problems.push(`"${docs[i].text}" and "${docs[j].text}" are stacked on each other`)
    return { panes: panes.length, problems }
  })
/** Check the layout once things have settled (and that it never needs a nudge to get there). */
const settled = async (label, panes) => {
  await page.waitForTimeout(700)
  const result = await layout()
  check(`${label}: ${panes} pane(s), each showing its own document`, result.panes === panes && result.problems.length === 0, JSON.stringify(result))
}
const split = (which) => page.locator('.dv-groupview.dv-active-group .dock-actions button').nth(which).click()

await settled('four notes in one pane', 1)

// ── The split buttons ──
await split(0)
await settled('after "split right"', 2)
await page.locator('.dv-groupview').first().locator('.dv-tab').first().click()
await split(1)
await settled('after "split below"', 3)

// ── The tab's own menu ──
await page.locator('.dv-groupview').first().locator('.dv-tab').first().click({ button: 'right' })
await page.locator('.popover .menu-item', { hasText: 'Split right' }).click()
await settled('after "Split right" from a tab’s menu', 4)

// ── Closing: a pane whose only tab closes goes away ──
await page.keyboard.press('Control+w')
await settled('after closing a tab with Ctrl+W', 3)
await page.locator('.dv-groupview').last().locator('.dv-tab .close').first().click()
await settled('after closing a tab with its ×', 2)

// ── Dragging a tab onto the side of a document ──
const drag = async (from, to) => {
  const source = await from.boundingBox()
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2)
  await page.mouse.down()
  await page.mouse.move(source.x + source.width / 2 + 12, source.y + source.height / 2 + 4, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 14 })
  await page.waitForTimeout(250)
  await page.mouse.move(to.x + 1, to.y)
  await page.mouse.move(to.x + 2, to.y)
  await page.mouse.up()
}
/** Open another note in the active pane, so it has a tab to spare. */
const addNote = async () => {
  await page.click('.sidebar button[title^="New note"]')
  await page.waitForTimeout(400)
  await page.keyboard.press('Escape')
}
await page.locator('.dv-groupview').first().locator('.dv-tab').first().click()
await addNote()
const firstPane = page.locator('.dv-groupview').first()
const firstContent = await firstPane.locator('.dv-content-container').boundingBox()
await drag(firstPane.locator('.dv-tab').first(), { x: firstContent.x + 30, y: firstContent.y + firstContent.height / 2 })
await settled('after dragging a tab to the left side of a document', 3)
const lastPane = page.locator('.dv-groupview').last()
const lastContent = await lastPane.locator('.dv-content-container').boundingBox()
await drag(page.locator('.dv-groupview').first().locator('.dv-tab').first(), { x: lastContent.x + lastContent.width / 2, y: lastContent.y + lastContent.height / 2 })
await settled('after dragging a pane’s only tab into the middle of another pane', 2)

// ── Right after a split, not only once things settle ──
await page.locator('.dv-groupview').first().locator('.dv-tab').first().click()
await addNote()
await split(0)
await page.waitForTimeout(150)
const soon = await layout()
// (Documents may still be fading in at this moment; what matters is that each is already in its own place.)
const placed = soon.problems.filter((problem) => !problem.includes('faded out'))
check('150 ms after a split, each pane already shows its own document in its place', placed.length === 0, JSON.stringify(soon))
await settled('…and it stays that way', 3)

// ── The window and the library change size ──
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1100, 760))
await settled('after making the window smaller', await page.locator('.dv-groupview').count())
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 900))
await settled('after making it bigger again', await page.locator('.dv-groupview').count())
await page.click('.titlebar button[title^="Show or hide the library"]')
await settled('after hiding the library', await page.locator('.dv-groupview').count())
await page.click('.titlebar button[title^="Show or hide the library"]')
await settled('after showing it again', await page.locator('.dv-groupview').count())

// ── Switching tabs inside a pane keeps that pane's document in place ──
await page.locator('.dv-groupview').first().locator('.dv-tab').first().click()
await addNote()
const busy = page.locator('.dv-groupview').first()
await busy.locator('.dv-tab').nth(0).click()
await settled('after switching tabs inside a pane', await page.locator('.dv-groupview').count())
await busy.locator('.dv-tab').nth(1).click()
await settled('after switching back', await page.locator('.dv-groupview').count())

check('no page errors', errors.length === 0, errors.join(' | '))
await app.close()
process.exit(failureCount() ? 1 : 0)
