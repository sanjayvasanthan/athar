// Dragging tabs: along the top bar they only reorder (the other tabs slide apart, no split preview);
// over a document they offer a split, but never over the pane a lone tab is being dragged out of.
import { join } from 'node:path'
import { check, failureCount, launch, outDir, passWelcome, shot } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'tab-drag-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)
for (let index = 0; index < 3; index++) {
  await page.click('.sidebar button[title^="New note"]')
  await page.waitForTimeout(500)
  await page.keyboard.press('Escape')
}
await page.waitForFunction(() => document.querySelectorAll('.dv-tab').length === 3)

const tabIds = () => page.evaluate(() => [...document.querySelectorAll('.dv-tab')].map((tab) => tab.dataset.tabPanelId))
const groups = () => page.evaluate(() => document.querySelectorAll('.dv-groupview').length)
const overlay = () =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll('.dv-drop-target-selection')].filter((element) => {
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && getComputedStyle(element).display !== 'none' && getComputedStyle(element).opacity !== '0'
    })
    return shown.map((element) => ({ cls: element.className, label: getComputedStyle(element, '::after').content, inHeader: !!element.closest('.dv-tabs-and-actions-container') }))
  })
const centre = async (locator) => {
  const box = await locator.boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
}
/** Press on a tab and move in small steps, so the drag starts and the drop targets react. */
const startDrag = async (tab) => {
  const from = await centre(tab)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 4, from.y + 2, { steps: 3 })
  await page.mouse.move(from.x + 12, from.y + 4, { steps: 3 })
  return from
}
const moveTo = async (x, y) => {
  await page.mouse.move(x, y, { steps: 12 })
  await page.waitForTimeout(250)
}
/** Let go (a last small move first, as a hand would, so Chromium knows the drop is accepted). */
const drop = async () => {
  const { x, y } = await page.evaluate(() => window.__pointer ?? { x: 0, y: 0 })
  await page.mouse.move(x + 1, y)
  await page.mouse.move(x + 2, y)
  await page.mouse.up()
  await page.waitForTimeout(600)
}
await page.evaluate(() => document.addEventListener('dragover', (event) => (window.__pointer = { x: event.clientX, y: event.clientY }), true))

const before = await tabIds()
const tabs = page.locator('.dv-tab')

// ── Hovering over the tab being dragged shows nothing ──
const first = await startDrag(tabs.nth(2))
await moveTo(first.x - 6, first.y)
const overOwn = await overlay()
check('no preview over the tab being dragged', overOwn.length === 0, JSON.stringify(overOwn))

// ── Along the top bar: no split preview, the other tabs slide apart ──
const target = await centre(tabs.nth(0))
await moveTo(target.box.x + 6, target.y)
const overTab = await overlay()
check('no split preview over another tab in the bar', overTab.length === 0, JSON.stringify(overTab))
const shifted = await page.evaluate(() => [...document.querySelectorAll('.dv-tab')].some((tab) => parseFloat(getComputedStyle(tab).marginLeft) > 10 || parseFloat(getComputedStyle(tab).marginRight) > 10))
check('the tabs slide apart to show where it will land', shifted)
await shot(page, '15-tab-reorder')
await drop()
const after = await tabIds()
check('the dropped tab moves to the front', after[0] === before[2] && after.length === 3, `${before} → ${after}`)
check('reordering keeps one pane', (await groups()) === 1)

// ── Over a document: a split preview, with its label ──
await startDrag(page.locator('.dv-tab').nth(1))
const content = await centre(page.locator('.dv-groupview .dv-content-container').first())
await moveTo(content.box.x + content.box.width - 40, content.y)
const overContent = await overlay()
check('dragging over the right of a document offers "Split right"', overContent.some((entry) => entry.label.includes('Split right') && !entry.inHeader), JSON.stringify(overContent))
await shot(page, '15-tab-split')
await drop()
check('dropping there makes two panes', (await groups()) === 2)

// ── A pane's only tab over its own document: nothing to split ──
const lone = page.locator('.dv-groupview').nth(1)
check('the new pane holds one tab', (await lone.locator('.dv-tab').count()) === 1)
await startDrag(lone.locator('.dv-tab').first())
const loneContent = await centre(lone.locator('.dv-content-container'))
await moveTo(loneContent.box.x + loneContent.box.width - 30, loneContent.y)
const overOwnPane = await overlay()
check('no split preview over the pane a lone tab comes from', overOwnPane.length === 0, JSON.stringify(overOwnPane))
// …but the other pane still offers a split.
const other = await centre(page.locator('.dv-groupview').nth(0).locator('.dv-content-container'))
await moveTo(other.box.x + 40, other.y)
const overOther = await overlay()
check('the other pane still offers a split', overOther.some((entry) => /Split/.test(entry.label)), JSON.stringify(overOther))
await drop()
check('dropping on the left of the other pane splits it', (await groups()) === 2)

// ── Into another pane's tab bar: it joins that pane, again without a preview box ──
const panes = page.locator('.dv-groupview')
const counts = async () => Promise.all([0, 1].map((index) => panes.nth(index).locator('.dv-tab').count()))
const [leftCount, rightCount] = await counts()
const fromPane = leftCount === 1 ? 0 : 1
await startDrag(panes.nth(fromPane).locator('.dv-tab').first())
const intoBar = await centre(panes.nth(1 - fromPane).locator('.dv-tab').first())
await moveTo(intoBar.box.x + intoBar.box.width - 4, intoBar.y)
const overOtherBar = await overlay()
check('no preview box in the other pane’s tab bar', overOtherBar.length === 0, JSON.stringify(overOtherBar))
await drop()
check('the tab joins the other pane', (await groups()) === 1 && (await page.locator('.dv-tab').count()) === leftCount + rightCount, `${await groups()} panes`)

check('no page errors', errors.length === 0, errors.join(' | '))
await app.close()
process.exit(failureCount() ? 1 : 0)
