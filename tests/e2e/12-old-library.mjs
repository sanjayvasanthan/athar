// A library written by Athar 1.0 (tests/fixtures/v10-library, made with make-v10-library.mjs), opened in this
// version, with the bugs reported after 1.1.0:
//   · the second page of an old note was invisible (two open notes shared one page list)
//   · double-clicking a header blanked the whole window
//   · a footnote switched the font away from the one chosen
// plus the related problems found while fixing them.
import { cpSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeSamplePdf } from './fixtures.mjs'
import { check, failureCount, insertMenu, launch, outDir, shot, textOutsidePages } from './harness.mjs'

const fixture = fileURLToPath(new URL('../fixtures/v10-library', import.meta.url))
const dataDir = join(outDir, 'old-library-data')
const errors = []

async function open() {
  const session = await launch({ fresh: false, dataDir })
  session.page.on('pageerror', (error) => errors.push(error.message))
  await session.page.waitForSelector('.tree-row', { timeout: 20000 })
  return session
}

const sheetsOf = (page, title) =>
  page.evaluate((name) => {
    const tab = [...document.querySelectorAll('.doc-tab')].find((element) => element.textContent.trim() === name)
    // The pane actually on screen: dockview keeps background tabs in the page.
    const pane = [...document.querySelectorAll('.note-pane')].find((element) => {
      const rect = element.getBoundingClientRect()
      return rect.width > 0 && element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
    })
    return { tab: !!tab, sheets: pane.querySelectorAll('.page-sheet').length, height: pane.querySelector('.note-content').scrollHeight }
  }, title)

// ── Every page of an old note shows, every time it is opened ──
let worst = Infinity
for (let run = 0; run < 4; run++) {
  rmSync(dataDir, { recursive: true, force: true })
  cpSync(fixture, join(dataDir, 'Library'), { recursive: true })
  const book = readdirSync(join(dataDir, 'Library', 'pdfs')).find((name) => name.endsWith('.text.json')).replace('.text.json', '')
  await makeSamplePdf(join(dataDir, 'Library', 'pdfs', `${book}.pdf`), 6)
  const { app, page } = await open()
  await page.locator('.doc-tab', { hasText: /^Untitled note$/ }).click()
  await page.waitForTimeout(2500)
  const { sheets } = await sheetsOf(page, 'Untitled note')
  const outside = await textOutsidePages(page)
  worst = Math.min(worst, outside.outside === 0 ? sheets : 0)
  if (run < 3) await app.close()
  else {
    check('an old note shows all of its pages every time it is opened (4 tries)', worst >= 4, `fewest pages seen: ${worst}`)

    // ── The honorific buttons follow the 1.1.1 defaults: Subḥānahu wa taʿālā replaces ʿAlayhis-salām ──
    const buttons = await page.locator('.note-pane:visible .tb-honorific').allTextContents()
    check('the fourth honorific button is Subḥānahu wa taʿālā', buttons[3] === 'سبحانه وتعالى' && !buttons.includes('عليه السلام'), JSON.stringify(buttons))

    // ── The other open note keeps its own page count ──
    await page.locator('.doc-tab', { hasText: /^Untitled note 2$/ }).click()
    await page.waitForTimeout(1500)
    check('a short note open beside it has one page', (await sheetsOf(page, 'Untitled note 2')).sheets === 1)
    await page.locator('.doc-tab', { hasText: /^Untitled note$/ }).click()
    await page.waitForTimeout(1500)
    check('switching back, the long note still has every page', (await sheetsOf(page, 'Untitled note')).sheets >= 4)

    // ── Double-clicking a header edits it instead of blanking the window ──
    await page.locator('.note-pane:visible .hf-zone.header').first().dblclick()
    await page.waitForTimeout(600)
    const afterHeader = await page.evaluate(() => ({ root: document.getElementById('root').children.length, editing: document.querySelectorAll('.hf-editor').length }))
    check('double-clicking the header opens it for editing', afterHeader.root > 0 && afterHeader.editing === 1, JSON.stringify(afterHeader))
    await page.keyboard.type('Kitāb al-Uṣūl')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    check('the header text is kept', ((await page.locator('.note-pane:visible .hf-zone.header .hf-text').first().textContent()) ?? '').includes('Kitāb al-Uṣūl'))
    await page.locator('.note-pane:visible .hf-zone.footer').nth(1).dblclick()
    await page.waitForTimeout(600)
    check('double-clicking the footer of page 2 works too', (await page.locator('.hf-editor').count()) === 1)
    await page.keyboard.press('Escape')

    // ── A footnote keeps the font that was chosen ──
    await page.locator('.note-pane:visible .note-content p').last().click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.locator('.note-pane:visible .tb-font').click()
    await page.locator('.font-menu .menu-item', { hasText: 'Calibri' }).first().click()
    await page.keyboard.type('Written in Calibri')
    await page.locator('.note-pane:visible button[title^="Footnote"]').click()
    await page.keyboard.type('The footnote')
    const footnoteFont = await page.evaluate(() => {
      const pane = [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility())
      const notes = pane.querySelectorAll('.fn-content')
      const last = notes[notes.length - 1]
      return getComputedStyle(last.querySelector('span') ?? last).fontFamily
    })
    check('a footnote is written in the chosen font', footnoteFont.startsWith('"Athar Calibri'), footnoteFont)
    check('the toolbar still says Calibri inside the footnote', (await page.locator('.note-pane:visible .tb-font').textContent()).includes('Calibri'))
    await page.keyboard.press('Control+Alt+f')
    await page.keyboard.type(' and after it')
    const paragraph = await page.evaluate(() => {
      const pane = [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility())
      const paragraphs = pane.querySelectorAll('.note-content p')
      const last = [...paragraphs].reverse().find((element) => element.textContent.trim())
      return { footnote: last.querySelector('.fn-content').textContent, text: last.textContent }
    })
    check('typing after leaving a footnote goes into the main text', paragraph.footnote === 'The footnote' && paragraph.text.endsWith('and after it'), JSON.stringify(paragraph))
    check('…and keeps the chosen font', (await page.locator('.note-pane:visible .tb-font').textContent()).includes('Calibri'))

    // ── A horizontal line can be selected (double-click), is highlighted, and can be deleted (as in Google Docs) ──
    await page.keyboard.press('Enter')
    await insertMenu(page, 'Horizontal line')
    const line = page.locator('.note-pane:visible .note-content hr').first()
    const lines = async () => page.locator('.note-pane:visible .note-content hr').count()
    const before = await lines()
    // (Edits less than 0.6 s apart are undone together, so leave a moment between inserting and deleting.)
    await page.waitForTimeout(800)
    await line.dblclick()
    const highlighted = await line.evaluate((element) => element.classList.contains('ProseMirror-selectednode') && getComputedStyle(element).backgroundColor !== 'rgba(0, 0, 0, 0)')
    check('double-clicking a line selects and highlights it', highlighted)
    await page.keyboard.press('Backspace')
    check('Backspace deletes the selected line', (await lines()) === before - 1)
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+a')
    check('a line inside a selection is highlighted too', await line.evaluate((element) => element.classList.contains('in-selection')))
    await page.keyboard.press('ArrowLeft')

    // ── Honorific buttons put the phrase in their own note ──
    await page.locator('.doc-tab', { hasText: /^Untitled note 2$/ }).click({ button: 'right' })
    await page.locator('.popover .menu-item', { hasText: 'Split right' }).click().catch(() => undefined)
    await page.waitForTimeout(800)
    const panes = page.locator('.note-pane')
    if ((await panes.count()) >= 2) {
      await panes.nth(0).locator('.note-content p').first().click()
      await panes.nth(1).locator('.tb-honorific').first().click()
      await page.waitForTimeout(300)
      const counts = await page.evaluate(() => [...document.querySelectorAll('.note-pane')].map((pane) => pane.querySelectorAll('.note-content .honorific').length))
      check('an honorific button inserts into the note it belongs to', counts[1] >= 1 && counts[0] === 1, JSON.stringify(counts))
    }

    // ── Keyboard goes to the document whose tab was clicked ──
    await page.locator('.doc-tab', { hasText: /^Untitled note$/ }).click()
    await page.waitForTimeout(300)
    await page.keyboard.press('Control+d')
    check('a shortcut works straight after clicking a tab', (await page.locator('.ink-layer.active').count()) >= 1)
    await page.keyboard.press('Escape')

    check('no errors', errors.length === 0, errors.join(' | '))
    await shot(page, '96-old-library')
    await app.close()
  }
}

console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
