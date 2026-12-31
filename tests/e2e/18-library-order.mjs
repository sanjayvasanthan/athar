/**
 * The library is arranged by dragging, not sorted: items can be put in any order inside any folder, moved into and
 * out of folders, and the order is kept. Older libraries open in the order they were last shown.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { check, failureCount, launch, outDir, passWelcome, shot } from './harness.mjs'

// Playwright cannot start a drag in a second app launched from the same process, so the part about older
// libraries runs in a process of its own.
const legacyOnly = process.argv.includes('--legacy')
let app, page, dataDir
if (!legacyOnly) {
  ;({ app, page, dataDir } = await launch())
  await passWelcome(page)
}

const rowNames = () => page.locator('.sidebar .tree-row:not(.fav-row) .name').allTextContents()
const row = (name) => page.locator('.sidebar .tree-row', { has: page.locator('.name', { hasText: new RegExp(`^${name}$`) }) }).first()
const indent = (name) => row(name).evaluate((element) => parseInt(element.style.paddingInlineStart))
const renameTo = async (name) => {
  await page.waitForSelector('.tree-row input.rename')
  await page.fill('.tree-row input.rename', name)
  await page.keyboard.press('Enter')
  await page.waitForSelector('.tree-row input.rename', { state: 'detached' })
}
const settle = () => page.waitForTimeout(450)

/** Drag one row onto part of another (0 = its top edge, 1 = its bottom edge), checking what is shown on the way. */
async function drag(fromName, toName, fraction, { during } = {}) {
  // Dragging needs the window in front (a relaunched window may open behind the previous one's place).
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.focus())
  const from = await row(fromName).boundingBox()
  const to = await row(toName).boundingBox()
  await page.mouse.move(from.x + 40, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + 44, from.y + from.height / 2 + 6, { steps: 3 })
  const x = to.x + 60
  const y = to.y + to.height * fraction
  await page.mouse.move(x, y, { steps: 12 })
  await page.mouse.move(x + 1, y)
  await page.waitForTimeout(220)
  const state = await page.evaluate(() => ({
    marker: document.querySelector('.drop-marker')?.classList.contains('on') ?? false,
    markerTop: document.querySelector('.drop-marker')?.style.transform ?? '',
    dragging: [...document.querySelectorAll('.tree-row.dragging .name')].map((element) => element.textContent),
    inside: [...document.querySelectorAll('.tree-row.drop-target .name')].map((element) => element.textContent),
    boxShadow: getComputedStyle(document.querySelector('.sidebar-scroll')).boxShadow
  }))
  if (during) await during(state)
  await page.mouse.up()
  await settle()
  return state
}

if (legacyOnly) {
  const oldDir = join(outDir, 'old-order')
  rmSync(oldDir, { recursive: true, force: true })
  mkdirSync(join(oldDir, 'Library'), { recursive: true })
  const item = (id, kind, name, createdAt) => ({ id, kind, name, parentId: null, createdAt, updatedAt: createdAt, pinned: false, deletedAt: null })
  writeFileSync(
    join(oldDir, 'Library', 'index.json'),
    JSON.stringify({ schemaVersion: 2, items: [item('n1', 'note', 'Oldest', 1000), item('n2', 'note', 'Newest', 3000), item('f1', 'folder', 'Folder', 2000), item('n3', 'note', 'Middle', 2000)] })
  )
  writeFileSync(join(oldDir, 'Library', 'settings.json'), JSON.stringify({ schemaVersion: 2, sort: { key: 'createdAt', dir: 'desc' } }))
  ;({ app, page } = await launch({ fresh: false, dataDir: oldDir }))
  if (await page.locator('.onboarding').count()) await passWelcome(page)
  await page.waitForSelector('.sidebar .tree-row')
  await page.waitForTimeout(800) // let the window finish arriving before dragging
  check('an older library keeps the order it was sorted in', JSON.stringify(await rowNames()) === JSON.stringify(['Folder', 'Newest', 'Middle', 'Oldest']), JSON.stringify(await rowNames()))
  await drag('Oldest', 'Folder', 0.1)
  check('and from then on it can be arranged freely', JSON.stringify(await rowNames()) === JSON.stringify(['Oldest', 'Folder', 'Newest', 'Middle']), JSON.stringify(await rowNames()))
  await app.close()
} else {
  // ── No sort menu; new items go to the end ──
  check('the library has no sort button', (await page.locator('.sidebar button[title="Sort"]').count()) === 0)
  for (const name of ['Alpha', 'Beta', 'Gamma']) {
    await page.click('.sidebar-head button[title^="New note (Ctrl+N)"]')
    await renameTo(name)
  }
  await page.locator('.sidebar-scroll').click({ position: { x: 100, y: 400 } }) // select nothing, so the folder goes to the top level
  await page.click('.sidebar-head button[title^="New folder"]')
  await renameTo('Box')
  await settle()
  check('new items are added at the end, in the order they were made', JSON.stringify(await rowNames()) === JSON.stringify(['Alpha', 'Beta', 'Gamma', 'Box']), JSON.stringify(await rowNames()))

  // ── Reorder at the top level ──
  const first = await drag('Gamma', 'Alpha', 0.15, {
    during: (state) => {
      check('while dragging, a marker shows the gap the item will land in', state.marker, JSON.stringify(state))
      check('the dragged row fades back', state.dragging.includes('Gamma'), JSON.stringify(state.dragging))
      check('the library box itself never lights up', state.boxShadow === 'none', state.boxShadow)
    }
  })
  check('dragging above a file puts the item before it', JSON.stringify(await rowNames()) === JSON.stringify(['Gamma', 'Alpha', 'Beta', 'Box']), JSON.stringify(await rowNames()))
  check('the marker and the faded row go away after the drop', (await page.locator('.drop-marker.on, .tree-row.dragging').count()) === 0)

  // The rows glide to their new places rather than jumping.
  await page.evaluate(() => {
    window.__rowAnimations = 0
    const original = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      if (this.classList?.contains('tree-row')) window.__rowAnimations++
      return original.apply(this, args)
    }
  })
  await drag('Gamma', 'Beta', 0.85)
  check('dragging below a file puts the item after it', JSON.stringify(await rowNames()) === JSON.stringify(['Alpha', 'Beta', 'Gamma', 'Box']), JSON.stringify(await rowNames()))
  check('rows glide to their new places after a drop', (await page.evaluate(() => window.__rowAnimations)) >= 2, String(await page.evaluate(() => window.__rowAnimations)))

  // ── Into a folder, then ordering inside it ──
  await drag('Alpha', 'Box', 0.5, {
    during: (state) => {
      check('over the middle of a folder, that folder is tinted (and no marker)', state.inside.includes('Box') && !state.marker, JSON.stringify(state))
    }
  })
  check('dropping on the middle of a folder moves the item into it', (await indent('Alpha')) > (await indent('Box')))
  await drag('Beta', 'Box', 0.9)
  let names = await rowNames()
  check('just below an open folder is the top of that folder', JSON.stringify(names) === JSON.stringify(['Gamma', 'Box', 'Beta', 'Alpha']) && (await indent('Beta')) > (await indent('Box')), JSON.stringify(names))
  await drag('Alpha', 'Beta', 0.1)
  names = await rowNames()
  check('items inside a folder can be put in any order', JSON.stringify(names) === JSON.stringify(['Gamma', 'Box', 'Alpha', 'Beta']), JSON.stringify(names))
  await drag('Beta', 'Gamma', 0.1)
  names = await rowNames()
  check('an item can be dragged back out of a folder to any place', JSON.stringify(names) === JSON.stringify(['Beta', 'Gamma', 'Box', 'Alpha']) && (await indent('Beta')) === (await indent('Box')), JSON.stringify(names))

  // ── A folder cannot go inside itself ──
  await drag('Box', 'Alpha', 0.3, {
    during: (state) => check('no place is offered inside the folder being dragged', !state.marker && state.inside.length === 0, JSON.stringify(state))
  })
  check('the folder stays where it was', JSON.stringify(await rowNames()) === JSON.stringify(['Beta', 'Gamma', 'Box', 'Alpha']), JSON.stringify(await rowNames()))

  // ── Folders can go anywhere too, and copies sit next to the original ──
  await drag('Box', 'Beta', 0.1)
  check('a folder can be placed above files', JSON.stringify(await rowNames()) === JSON.stringify(['Box', 'Alpha', 'Beta', 'Gamma']), JSON.stringify(await rowNames()))
  await row('Beta').click({ button: 'right' })
  await page.click('.menu-item:has-text("Duplicate")')
  await settle()
  check('a duplicate goes just below the original', JSON.stringify(await rowNames()) === JSON.stringify(['Box', 'Alpha', 'Beta', 'Copy of Beta', 'Gamma']), JSON.stringify(await rowNames()))
  await shot(page, '180-library-order')

  // ── The order is kept ──
  await app.close()
  ;({ app, page } = await launch({ fresh: false, dataDir }))
  await page.waitForSelector('.sidebar .tree-row')
  await page.waitForTimeout(600)
  if ((await row('Alpha').count()) === 0) await row('Box').click()
  await page.waitForTimeout(300)
  check('the arranged order is still there after a restart', JSON.stringify(await rowNames()) === JSON.stringify(['Box', 'Alpha', 'Beta', 'Copy of Beta', 'Gamma']), JSON.stringify(await rowNames()))
  await app.close()

  // ── A library from an older version opens in the order it was last sorted ──
  let legacyFailed = false
  try {
    process.stdout.write(execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--legacy'], { encoding: 'utf8' }))
  } catch (error) {
    process.stdout.write(error.stdout ?? '')
    legacyFailed = true
  }
  check('older libraries (run separately)', !legacyFailed)
}

console.log(failureCount() ? `\n${failureCount()} check(s) failed` : '\nAll library order checks passed')
process.exit(failureCount() ? 1 : 0)
