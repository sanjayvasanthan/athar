/**
 * Shared helpers for the end-to-end checks. Each run launches the built app
 * (run `npm run build` first) against a throw-away data folder, so the real
 * library is never touched.
 */
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const outDir = join(root, 'test-output')

export async function launch({ fresh = true, dataDir = join(outDir, process.env.TEST_DATA ?? 'user-data') } = {}) {
  if (fresh) rmSync(dataDir, { recursive: true, force: true })
  mkdirSync(dataDir, { recursive: true })
  const app = await electron.launch({ args: [root], cwd: root, env: { ...process.env, ATHAR_DATA_DIR: dataDir } })
  const page = await app.firstWindow()
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('[renderer error]', message.text())
  })
  page.on('pageerror', (error) => console.log('[page error]', error.message))
  await page.waitForLoadState('domcontentloaded')
  // A fixed, roomy window, so every toolbar button is on the bar (narrower windows move some into the ⋮ menu).
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 900))
  return { app, page, dataDir }
}

export const shot = (page, name) => page.screenshot({ path: join(outDir, `${name}.png`) })

let failures = 0
export function check(label, condition, detail = '') {
  if (condition) console.log(`  ok   ${label}`)
  else {
    failures++
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`)
  }
}
export const failureCount = () => failures

/** Complete the first-run welcome screens. */
export async function passWelcome(page) {
  await page.waitForSelector('.onboarding', { timeout: 20000 })
  // Continue through however many steps the introduction has (older versions had fewer).
  for (let step = 0; step < 8; step++) {
    if ((await page.locator('.onboarding:not(.leaving)').count()) === 0) break
    await page.click('.onboarding .btn.primary')
  }
  await page.waitForSelector('.onboarding', { state: 'detached' })
}

/** Make native save dialogs return a fixed path so exports can be tested unattended. */
export async function stubSaveDialog(app, filePath) {
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target })
  }, filePath)
}

export async function stubOpenDialog(app, filePaths) {
  await app.evaluate(({ dialog }, targets) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: targets })
  }, filePaths)
}

/** Every visible line of text must sit inside the printable area of some page. */
export async function textOutsidePages(page) {
  return page.evaluate(() => {
    // Use the note that is currently visible (other tabs may hold hidden editors).
    const root = [...document.querySelectorAll('.note-content')].find((element) => {
      const rect = element.getBoundingClientRect()
      const probe = document.elementFromPoint(rect.left + Math.min(rect.width, 400) / 2, Math.max(rect.top, 0) + 40)
      return rect.width > 0 && !!probe && element.closest('.note-pane').contains(probe)
    }) ?? [...document.querySelectorAll('.note-content')].find((element) => element.checkVisibility({ visibilityProperty: true }))
    const stack = root.closest('.page-stack')
    const sheets = [...stack.querySelectorAll('.page-sheet')].map((sheet) => sheet.getBoundingClientRect())
    const style = getComputedStyle(stack)
    const scale = stack.getBoundingClientRect().width / stack.offsetWidth
    const top = parseFloat(style.getPropertyValue('--pg-mt')) * scale
    const bottom = parseFloat(style.getPropertyValue('--pg-mb')) * scale
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    let outside = 0
    let total = 0
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      range.selectNodeContents(node)
      for (const rect of range.getClientRects()) {
        if (rect.height < 2) continue
        total++
        const ok = sheets.some((sheet) => rect.top >= sheet.top + top - 4 && rect.bottom <= sheet.bottom - bottom + 4)
        if (!ok) outside++
      }
    }
    return { outside, total, pages: sheets.length }
  })
}

const STYLE_LABELS = { p: 'Normal text', h1: 'Title', h2: 'Heading 1', h3: 'Heading 2', h4: 'Heading 3' }

/** Choose a paragraph style from the toolbar's style menu (p, h1 = Title, h2 = Heading 1 …). */
export async function setStyle(page, style) {
  await page.locator('.note-pane:visible .tb-style').first().click()
  await page.locator('.popover .menu-item', { hasText: new RegExp(`^${STYLE_LABELS[style]}$`) }).first().click()
}

/** Open the File menu and choose an entry; pass two labels for a submenu (e.g. 'Download', 'PDF'). */
export async function fileMenu(page, ...labels) {
  await page.locator('.note-pane:visible .tb-file').first().click()
  for (const [index, label] of labels.entries()) {
    const item = page.locator('.popover .menu-item', { hasText: label }).last()
    if (index < labels.length - 1) await item.hover()
    else await item.click()
    await page.waitForTimeout(160)
  }
}

/** Open the + (Insert) menu and choose an entry, optionally inside a submenu. */
export async function insertMenu(page, ...labels) {
  await page.locator('.note-pane:visible .tb-insert').first().click()
  for (const [index, label] of labels.entries()) {
    const item = page.locator('.popover .menu-item', { hasText: label }).last()
    if (index < labels.length - 1) await item.hover()
    else await item.click()
    await page.waitForTimeout(160)
  }
}

/**
 * Wait for a tab switch to finish. Switching tabs crossfades: for a moment the outgoing document stays visible
 * underneath the incoming one, so ".note-pane:visible" can match both until it is over.
 */
export async function tabsSettled(page) {
  await page.waitForFunction(() => {
    const shown = [...document.querySelectorAll('.dv-render-overlay')].filter((overlay) => getComputedStyle(overlay).visibility !== 'hidden')
    return shown.length <= document.querySelectorAll('.dv-groupview').length
  })
}
