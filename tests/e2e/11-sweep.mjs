// A sweep over every control: each toolbar button, every entry of every menu (and submenu), the table,
// page and honorific menus, headers and footers, drawing tools, every settings page and every interface
// language. After each action the window must still be showing Athar, with no errors logged.
import { join } from 'node:path'
import { check, failureCount, launch, outDir, passWelcome, shot, stubOpenDialog, stubSaveDialog } from './harness.mjs'
import { makeSamplePdf } from './fixtures.mjs'

const { app, page } = await launch({ dataDir: join(outDir, `sweep-data${process.env.SWEEP_PART ?? ''}`) })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => {
  if (message.type() === 'error' && !/Autofill|DevTools/.test(message.text())) errors.push(message.text().split('\n')[0])
})
await stubSaveDialog(app, join(outDir, 'sweep-download'))
await passWelcome(page)

// SWEEP_FROM=n starts at the n-th section (for re-running the end of the sweep while fixing it).
const FROM = Number(process.env.SWEEP_FROM ?? 0)
// SWEEP_TO=n stops after the n-th section, and SWEEP_MENUS=a-b takes only the a-th to b-th toolbar menu. Together with
// SWEEP_PART (a name for the data folder) the sweep can run as several parts at the same time.
const TO = Number(process.env.SWEEP_TO ?? 99)
const [MENU_FROM, MENU_TO] = (process.env.SWEEP_MENUS ?? '0-99').split('-').map(Number)
let problems = 0
/** After every action: Athar is still on screen and nothing went wrong. */
async function guard(label) {
  await page.waitForTimeout(250)
  const state = await page.evaluate(() => ({ root: document.getElementById('root')?.children.length ?? 0, crashed: document.querySelectorAll('.error-boundary').length }))
  const ok = state.root > 0 && state.crashed === 0 && errors.length === 0
  if (!ok) {
    problems++
    console.log(`  FAIL ${label} — ${state.root ? '' : 'blank window; '}${state.crashed ? 'crash screen; ' : ''}${errors.join(' | ').slice(0, 400)}`)
    await shot(page, `sweep-fail-${problems}`)
    if (state.crashed) await page.locator('.error-boundary .btn.primary').first().click().catch(() => undefined)
  }
  errors.length = 0
  return ok
}

const NOTE = 'Sweep note'
async function backToNote() {
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  // Escape has closed most dialogs already: give them time to fade before looking for one still open.
  await page.waitForTimeout(250)
  for (let i = 0; i < 4 && (await page.locator('.dialog-backdrop').count()); i++) {
    await page.locator('.dialog-backdrop').last().locator('.dialog-head .icon-btn').click({ timeout: 1500 }).catch(() => page.keyboard.press('Escape'))
    await page.waitForTimeout(150)
  }
  await page.locator('.doc-tab', { hasText: NOTE }).first().click().catch(() => undefined)
  if (await page.locator('.note-pane:visible.viewing').count()) {
    await page.locator('.note-pane:visible .tb-mode').click()
    await page.locator('.popover .menu-item', { hasText: 'Editing' }).click()
  }
  await page.waitForTimeout(150)
}

async function selectSomeText() {
  await page.locator('.note-pane:visible .note-content p').first().click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
}

/** Marks every entry of the open menu (and the submenus) with data-sweep ids and returns them. */
async function listMenu() {
  await page.waitForSelector('.popover .menu', { timeout: 3000 }).catch(() => undefined)
  return page.evaluate(() => {
    const out = []
    let n = 0
    const walk = (menu, prefix) => {
      for (const item of menu.querySelectorAll(':scope > .menu-item, :scope > div > .menu-item')) {
        const id = `s${n++}`
        item.setAttribute('data-sweep', id)
        const label = (item.textContent ?? '').trim().slice(0, 40)
        out.push({ id, label: prefix + label, disabled: item.disabled, submenu: !!item.querySelector('.submenu-arrow') })
      }
    }
    const menus = document.querySelectorAll('.popover .menu')
    if (menus.length) walk(menus[menus.length - 1], '')
    return out
  })
}

/** Opens a menu with `open`, then chooses every entry in turn (one level of submenus). */
async function sweepMenu(name, open, { skip = [], prepare = async () => undefined } = {}) {
  await prepare()
  await open()
  const top = await listMenu()
  await page.keyboard.press('Escape')
  for (const entry of top) {
    if (entry.disabled || skip.some((word) => entry.label.includes(word))) continue
    const paths = [[entry.label]]
    if (entry.submenu) {
      await prepare()
      await open()
      await listMenu()
      await page.locator('.popover .menu-item', { hasText: entry.label }).first().hover()
      await page.waitForTimeout(250)
      const sub = await listMenu()
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      paths.length = 0
      for (const child of sub) if (!child.disabled && !skip.some((word) => child.label.includes(word))) paths.push([entry.label, child.label])
    }
    for (const path of paths) {
      await prepare()
      await open()
      try {
        for (const [index, label] of path.entries()) {
          const item = page.locator('.popover .menu-item', { hasText: label }).last()
          if (index < path.length - 1) {
            await item.hover()
            await page.waitForTimeout(250)
          } else await item.click({ timeout: 3000 })
        }
      } catch (error) {
        console.log(`  note: ${name} › ${path.join(' › ')} could not be clicked (${error.message.split('\n')[0]})`)
      }
      await page.waitForTimeout(400)
      await guard(`${name} › ${path.join(' › ')}`)
      await backToNote()
    }
  }
}

// ── A note with some content ──
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.locator('.note-pane:visible .tb-file').click()
await page.locator('.popover .menu-item', { hasText: 'Rename' }).click()
await page.fill('.dialog input', NOTE)
await page.keyboard.press('Enter')
await page.locator('.note-pane:visible .note-content').click()
await page.keyboard.insertText('The first paragraph of the sweep note, with enough words to select.')
await page.keyboard.press('Enter')
for (let i = 0; i < 60; i++) {
  await page.keyboard.insertText(`Line ${i} of the sweep note.`)
  await page.keyboard.press('Enter')
}
await guard('typing a long note')

if (FROM <= 1 && TO >= 1) {
// ── Every toolbar menu ──
const button = (title) => () => page.locator(`.note-pane:visible button[title^="${title}"]`).first().click()
const cls = (selector) => () => page.locator(`.note-pane:visible ${selector}`).first().click()
const menus = [
  () => sweepMenu('File', cls('.tb-file'), { skip: ['Print', 'Move to trash'], prepare: selectSomeText }),
  () => sweepMenu('Insert', cls('.tb-insert'), { prepare: selectSomeText }),
  () => sweepMenu('Zoom', cls('.tb-zoom')),
  () => sweepMenu('Styles', cls('.tb-style'), { prepare: selectSomeText }),
  () => sweepMenu('Font', cls('.tb-font'), { prepare: selectSomeText }),
  () => sweepMenu('Align', button('Align'), { prepare: selectSomeText }),
  () => sweepMenu('Line spacing', button('Line & paragraph spacing'), { prepare: selectSomeText }),
  () => sweepMenu('Bullet styles', button('Bullet styles'), { prepare: selectSomeText }),
  () => sweepMenu('Numbering styles', button('Numbering styles'), { prepare: selectSomeText }),
  () => sweepMenu('More', button('More'), { prepare: selectSomeText }),
  () => sweepMenu('All honorifics', button('All honorifics'), { prepare: selectSomeText }),
  () => sweepMenu('Pages', button('Add, move or delete pages')),
  () => sweepMenu('Editing mode', cls('.tb-mode'))
]
for (const [index, sweep] of menus.entries()) if (index >= MENU_FROM && index <= MENU_TO) await sweep()
}

if (FROM <= 2 && TO >= 2) {
// ── Every plain toolbar button, with text selected ──
const titles = await page.evaluate(() =>
  [...document.querySelectorAll('.note-pane .docs-toolbar button[title], .note-pane .note-status button[title], .note-pane .status-bar button[title]')]
    .filter((element) => element.offsetParent && !element.disabled)
    .map((element) => element.title)
)
for (const title of titles) {
  if (/Print|Insert image|Font|Zoom|Styles|Align|spacing|styles|^More$|honorifics|pages|Editing mode|Insert$|Hide the Islamic/.test(title)) continue
  await selectSomeText()
  await page.locator(`.note-pane:visible button[title="${title}"]`).first().click({ timeout: 3000 }).catch((error) => console.log(`  note: ${title} — ${error.message.split('\n')[0]}`))
  await page.waitForTimeout(300)
  await guard(`button “${title}”`)
  await backToNote()
}
}

if (FROM <= 3 && TO >= 3) {
// ── Islamic blocks, inserted through their dialogs ──
for (const [title, fill] of [
  ['Qur’an quotation', async () => page.locator('.dialog input').first().fill('1')],
  ['Ḥadīth quotation', async () => page.locator('.dialog textarea').first().fill('إنما الأعمال بالنيات')],
  ['Scholar quotation', async () => page.locator('.dialog textarea').first().fill('العلم قبل القول والعمل')]
]) {
  await page.locator('.note-pane:visible .note-content p').last().click()
  await page.locator(`.note-pane:visible button[title^="${title}"]`).click()
  await page.waitForSelector('.dialog')
  await fill()
  await page.locator('.dialog .dialog-foot .btn.primary').click()
  await guard(`insert ${title}`)
  await backToNote()
}
}

if (FROM <= 4 && TO >= 4) {
// ── Headers and footers on several pages ──
// The buttons before may have undone the long note's second page.
if ((await page.locator('.note-pane:visible .hf-zone.header').count()) < 2) {
  await page.locator('.note-pane:visible .note-content p').last().click()
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(500)
}
for (const kind of ['header', 'footer']) {
  for (const index of [0, 1]) {
    const zone = page.locator(`.note-pane:visible .hf-zone.${kind}`).nth(index)
    await zone.scrollIntoViewIfNeeded()
    await zone.dblclick()
    await page.waitForTimeout(400)
    const editing = await page.locator('.hf-editor').count()
    check(`double-clicking the ${kind} of page ${index + 1} edits it`, editing === 1)
    await page.keyboard.type(` ${kind} ${index + 1}`)
    await page.locator('.hf-options .btn', { hasText: 'Page number' }).click()
    await page.locator('.hf-options label', { hasText: 'Different first page' }).click()
    await page.locator('.hf-options label', { hasText: 'Different first page' }).click()
    await page.keyboard.press('Escape')
    await guard(`${kind} of page ${index + 1}`)
  }
}
await backToNote()
}

if (FROM <= 5 && TO >= 5) {
// ── Tables: every entry of the table menu ──
await page.locator('.note-pane:visible .note-content p').last().click()
await page.locator('.note-pane:visible .tb-insert').click()
await page.locator('.popover .menu-item', { hasText: 'Table' }).first().hover()
await page.locator('.table-grid-picker .cell').nth(12).click()
await guard('insert a table')
const inTable = async () => {
  if (!(await page.locator('.note-pane:visible .note-content td').count())) {
    await page.locator('.note-pane:visible .note-content p').last().click()
    await page.locator('.note-pane:visible .tb-insert').click()
    await page.locator('.popover .menu-item', { hasText: 'Table' }).first().hover()
    await page.locator('.table-grid-picker .cell').nth(12).click()
  }
  await page.locator('.note-pane:visible .note-content td').first().click()
}
await sweepMenu('Table options', () => page.locator('.note-pane:visible .context button', { hasText: 'Table options' }).click(), { prepare: inTable })
}

if (FROM <= 6 && TO >= 6) {
// ── Right-click menu ──
await selectSomeText()
const point = await page.locator('.note-pane:visible .note-content p').first().boundingBox()
const rightClick = async () => {
  await app.evaluate(({ BrowserWindow }, at) => {
    BrowserWindow.getAllWindows()[0].webContents.emit('context-menu', {}, { x: at.x, y: at.y, misspelledWord: 'sweap', dictionarySuggestions: ['sweep'], isEditable: true, selectionText: 'first', editFlags: {} })
  }, { x: Math.round(point.x + 30), y: Math.round(point.y + 5) })
  await page.waitForSelector('.popover .menu')
}
await sweepMenu('Right-click menu', rightClick, { prepare: selectSomeText })
}

if (FROM <= 7 && TO >= 7) {
// ── Drawing: every tool, a stroke each, undo and redo ──
await page.keyboard.press('Control+d')
await page.waitForSelector('.ink-layer.active')
const toolTitles = await page.evaluate(() => [...document.querySelectorAll('.note-pane .ink-toolbar button[title], .note-pane .toolbar.secondary button[title]')].filter((element) => element.offsetParent).map((element) => element.title))
const layer = await page.locator('.note-pane:visible .ink-layer.active').first().boundingBox()
for (const title of toolTitles) {
  if (/Done|Return to typing/.test(title)) continue
  await page.locator(`.note-pane:visible button[title="${title}"]`).first().click().catch(() => undefined)
  await page.mouse.move(layer.x + 200, layer.y + 300)
  await page.mouse.down()
  await page.mouse.move(layer.x + 260, layer.y + 340, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.press('Escape').catch(() => undefined)
  if (!(await page.locator('.ink-layer.active').count())) await page.keyboard.press('Control+d')
  await guard(`drawing tool “${title}”`)
}
await page.keyboard.press('Control+z')
await page.keyboard.press('Control+y')
await page.keyboard.press('Escape')
await guard('drawing undo / redo')
await backToNote()
}

if (FROM <= 8 && TO >= 8) {
// ── A second note beside the first, and a book ──
await page.keyboard.press('Control+n')
await page.waitForTimeout(800)
await page.keyboard.press('Escape')
await page.locator('.note-pane:visible .note-content').click()
await page.keyboard.insertText('Second note')
await page.locator('[title^="Move the current tab to a pane on the right"], [title^="Split right"]').first().click().catch(() => undefined)
await guard('two notes side by side')
await stubOpenDialog(app, [await makeSamplePdf(join(outDir, 'sample-book.pdf'), 6)])
await page.keyboard.press('Control+o')
await page.waitForSelector('.pdf-viewer, .pdf-pane', { timeout: 15000 }).catch(() => undefined)
await page.waitForTimeout(1500)
await guard('import and open a book')
const pdfTitles = await page.evaluate(() => [...document.querySelectorAll('.pdf-toolbar button[title], .pdf-viewer button[title]')].filter((element) => element.offsetParent && !element.disabled).map((element) => element.title))
for (const title of pdfTitles) {
  if (/Full-screen|Export an annotated/.test(title)) continue
  await page.locator(`button[title="${title}"]`).first().click({ timeout: 3000 }).catch(() => undefined)
  await page.waitForTimeout(300)
  await guard(`book button “${title}”`)
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
}
}

if (FROM <= 9 && TO >= 9) {
// ── Library menus ──
const firstRow = page.locator('.sidebar .tree-row', { hasText: /^Untitled note/ }).first()
await sweepMenu('Library item menu', () => firstRow.click({ button: 'right' }), { skip: ['Delete permanently'] })
}

if (FROM <= 10 && TO >= 10) {
// ── Settings: every page, every select and checkbox ──
await page.keyboard.press('Control+,')
await page.waitForSelector('.settings-nav')
const sections = await page.locator('.settings-nav button').allTextContents()
for (const section of sections) {
  await page.locator('.settings-nav button', { hasText: section }).first().click()
  await guard(`settings › ${section}`)
  const selects = page.locator('.settings-page select')
  for (let i = 0; i < (await selects.count()); i++) {
    const select = selects.nth(i)
    const id = await select.evaluate((element) => element.closest('label, .field-row, .row')?.textContent?.slice(0, 40) ?? '')
    if (/Interface language|Language/.test(id)) continue
    const values = await select.evaluate((element) => [...element.options].map((option) => option.value))
    const original = await select.inputValue()
    for (const value of values.slice(0, 6)) {
      await select.selectOption(value)
      await guard(`settings › ${section} › ${id.trim()} = ${value}`)
    }
    await select.selectOption(original)
  }
  const boxes = page.locator('.settings-page input[type=checkbox]')
  for (let i = 0; i < (await boxes.count()); i++) {
    await boxes.nth(i).click()
    await guard(`settings › ${section} › checkbox ${i + 1}`)
    await boxes.nth(i).click()
  }
}
await page.locator('.dialog-head .icon-btn').click()
}

if (FROM <= 11 && TO >= 11) {
// ── Every interface language ──
if (!(await page.locator('.note-pane').count())) {
  await page.keyboard.press('Control+n')
  await page.waitForSelector('.note-pane .docs-toolbar')
  await page.keyboard.press('Escape')
}
for (const code of ['ar', 'ur', 'fa', 'fr', 'de', 'tr', 'id', 'ms', 'bn', 'en']) {
  await page.keyboard.press('Control+,')
  await page.locator('.settings-nav button').first().click()
  await page.locator('.settings-page select').first().selectOption(code)
  await page.waitForEvent('load', { timeout: 20000 }).catch(() => undefined)
  await page.waitForSelector('.titlebar', { timeout: 20000 })
  await page.waitForTimeout(1200)
  const layout = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    toolbars: [...document.querySelectorAll('.docs-toolbar .main-row')].filter((row) => row.offsetParent).length,
    toolbarWraps: [...document.querySelectorAll('.docs-toolbar .main-row')].some((row) => row.offsetParent && row.scrollWidth > row.clientWidth + 2)
  }))
  check(`interface in ${code} loads`, layout.lang === code, JSON.stringify(layout))
  check(`interface in ${code} fits the window`, layout.toolbars > 0 && !layout.overflow && !layout.toolbarWraps, JSON.stringify(layout))
  await guard(`interface language ${code}`)
  await shot(page, `sweep-lang-${code}`)
}
}

await app.close()
check('every control works without errors', problems === 0, `${problems} problem(s)`)
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
