// Qur'an / ḥadīth / scholar blocks, shaded boxes, text direction buttons, pasted Arabic and the caret
// beside a horizontal line (the 1.2 improvements).
import { join } from 'node:path'
import { check, failureCount, insertMenu, launch, outDir, passWelcome, shot } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'blocks-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await passWelcome(page)
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')
await page.locator('.note-content').click()

const editor = (fn, arg) => page.evaluate(([source, value]) => new Function('ed', 'value', source)(document.querySelector('.note-pane:not([hidden]) .note-content').editor, value), [fn, arg])
/** Ctrl+End, then wait until the editor has caught up with the cursor (the browser reports the move a moment later). */
const toEnd = async () => {
  // After a click in the block panel, the keyboard returns to the note a frame later.
  await page.waitForFunction(() => document.activeElement?.classList.contains('note-content'))
  await page.keyboard.press('Control+End')
  await page.waitForFunction(() => {
    const ed = document.querySelector('.note-pane:not([hidden]) .note-content').editor
    return ed.state.selection.$from.index(0) === ed.state.doc.childCount - 1
  })
}
const pickFont = async (name) => {
  await page.locator('.note-pane:visible button.tb-font').click()
  await page.locator('.popover .menu-item', { hasText: new RegExp(`^${name}$`) }).first().click()
  await page.waitForTimeout(200)
}
const pickColour = async (hex) => {
  await page.locator('.note-pane:visible button[title="Text colour"]').click()
  await page.locator(`.popover .color-grid button[title="${hex}"]`).click()
  await page.waitForTimeout(150)
}
const insertBlock = async (title, arabic, translation) => {
  await page.click(`.note-pane:visible button[title^="${title}"]`)
  await page.waitForSelector('.dialog')
  const textarea = page.locator('.dialog textarea').first()
  await textarea.fill(arabic)
  const font = await textarea.evaluate((element) => getComputedStyle(element).fontFamily)
  if (translation) await page.locator('.dialog textarea').nth(1).fill(translation)
  await page.click('.dialog .btn.primary')
  await page.waitForTimeout(400)
  return font
}

// ── Text direction buttons are on the bar ──
check('left-to-right button on the toolbar', await page.locator('.note-pane:visible .toolbar button[title^="Left-to-right text"]').isVisible())
check('right-to-left button on the toolbar', await page.locator('.note-pane:visible .toolbar button[title^="Right-to-left text"]').isVisible())
await page.keyboard.type('Direction test')
await page.click('.note-pane:visible .toolbar button[title^="Right-to-left text"]')
check('the right-to-left button sets the paragraph direction', (await editor('return ed.getAttributes("paragraph").dir')) === 'rtl')
await page.click('.note-pane:visible .toolbar button[title^="Right-to-left text"]')
check('…and clicking it again turns it off', (await editor('return ed.getAttributes("paragraph").dir ?? null')) === null)
await page.keyboard.press('End')
await page.keyboard.press('Enter')

// ── A ḥadīth: note's font in the dialog, black translation, ordinary line spacing ──
const hadithArabic = 'إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى، فَمَنْ كَانَتْ هِجْرَتُهُ إِلَى اللَّهِ وَرَسُولِهِ فَهِجْرَتُهُ إِلَى اللَّهِ وَرَسُولِهِ، وَمَنْ كَانَتْ هِجْرَتُهُ لِدُنْيَا يُصِيبُهَا أَوِ امْرَأَةٍ يَنْكِحُهَا فَهِجْرَتُهُ إِلَى مَا هَاجَرَ إِلَيْهِ'
const dialogFont = await insertBlock('Ḥadīth quotation', hadithArabic, 'Actions are only by intentions.')
check('the ḥadīth dialog shows the Arabic in the note’s font', dialogFont.includes('Athar Calibri'), dialogFont)
const hadith = await page.evaluate(() => {
  const block = [...document.querySelectorAll('.note-pane:not([hidden]) .ib[data-islamic="hadith"]')].pop()
  const arabic = block.querySelector('.ib-arabic')
  const style = getComputedStyle(arabic)
  const paragraph = getComputedStyle(document.querySelector('.note-pane:not([hidden]) .note-content > p'))
  return {
    translationColour: getComputedStyle(block.querySelector('.ib-translation')).color,
    arabicFont: style.fontFamily,
    lineRatio: parseFloat(style.lineHeight) / parseFloat(style.fontSize),
    paragraphRatio: parseFloat(paragraph.lineHeight) / parseFloat(paragraph.fontSize)
  }
})
check('a ḥadīth translation is black, not green', hadith.translationColour === 'rgb(0, 0, 0)', hadith.translationColour)
check('the ḥadīth Arabic uses the note’s line spacing (as when pasted)', Math.abs(hadith.lineRatio - hadith.paragraphRatio) < 0.02, JSON.stringify(hadith))
const gap = await page.evaluate(() => {
  const block = [...document.querySelectorAll('.note-pane:not([hidden]) .ib[data-islamic="hadith"]')].pop()
  const paragraph = getComputedStyle(document.querySelector('.note-pane:not([hidden]) .note-content > p'))
  return { gap: block.querySelector('.ib-translation').getBoundingClientRect().top - block.querySelector('.ib-arabic').getBoundingClientRect().bottom, line: parseFloat(paragraph.lineHeight) }
})
check('a blank line separates the Arabic from the translation', Math.abs(gap.gap - gap.line) < 2, JSON.stringify(gap))

// ── The options panel on the right ──
check('the block options are in a panel on the right', await page.locator('.note-pane:visible .block-panel').isVisible())
check('…not in the bar above the page', (await page.locator('.note-pane:visible .toolbar.context').count()) === 0)
const panelBox = await page.locator('.note-pane:visible .block-panel').boundingBox()
const paneBox = await page.locator('.note-pane:visible .note-body').boundingBox()
check('the panel is down the right-hand side', panelBox.x + panelBox.width > paneBox.x + paneBox.width - 40 && panelBox.height > panelBox.width, JSON.stringify(panelBox))
const panelText = await page.locator('.block-panel').innerText()
check('the panel has the bar’s buttons', ['Ḥadīth', 'Edit details…', 'Frame', 'Style all…'].every((label) => panelText.toLowerCase().includes(label.toLowerCase())) && (await page.locator('.block-panel button[title="Delete this block"]').count()) === 1, panelText)
const frameAt = async (label) => {
  await page.locator('.block-panel .icon-btn', { hasText: 'Frame' }).click()
  await page.locator('.popover .menu-item', { hasText: label }).click()
  await page.waitForTimeout(150)
}
await frameAt('Side bar')
check('choosing a frame in the panel frames the block', (await page.locator('.note-pane:visible .ib[data-islamic="hadith"]').last().getAttribute('data-frame')) === 'bar')
check('…and the cursor stays in the block', await editor('return ed.isActive("islamicBlock") || !!ed.state.selection.$from.node(1)?.type.name.match(/islamicBlock/)'))
await frameAt('Use note default')

// ── Font and colour can be changed on the block's text ──
const translation = page.locator('.note-pane:visible .ib[data-islamic="hadith"] .ib-translation').last()
await translation.click({ clickCount: 3 })
await pickColour('#cc0000')
await translation.click({ clickCount: 3 })
await pickFont('Times New Roman')
const restyled = await translation.evaluate((element) => {
  const span = element.querySelector('span[data-font]')
  return { font: span?.getAttribute('data-font'), colour: span ? getComputedStyle(span).color : getComputedStyle(element).color, text: element.textContent }
})
check('a new font applies to the block’s text', restyled.font === 'Times New Roman', JSON.stringify(restyled))
check('…and keeps the colour chosen before it', restyled.colour === 'rgb(204, 0, 0)', JSON.stringify(restyled))
check('…on the whole line that was selected', restyled.text === 'Actions are only by intentions.' && (await translation.locator('span').count()) === 1, await translation.innerHTML())
const arabic = page.locator('.note-pane:visible .ib[data-islamic="hadith"] .ib-arabic').last()
await arabic.click({ clickCount: 3 })
await pickFont('Amiri')
const amiri = await arabic.evaluate((element) => {
  const span = element.querySelector('span[data-font="Amiri"]')
  const lines = span.getClientRects()
  return { font: getComputedStyle(span).fontFamily, lh: parseFloat(getComputedStyle(span).lineHeight) / parseFloat(getComputedStyle(span).fontSize), lines: lines.length }
})
check('the block’s Arabic can be put in another font', amiri.font.includes('Amiri'), amiri.font)
check('Amiri gets taller lines so its ḥarakāt stay clear of the next line', amiri.lh > 1.7, JSON.stringify(amiri))

// Font changes in a list keep the other styles of the list's text too.
await toEnd()
await page.keyboard.press('Enter')
await page.keyboard.type('- First item in a list')
const item = page.locator('.note-pane:visible .note-content li p').last()
await item.click({ clickCount: 3 })
await pickColour('#1155cc')
await item.click({ clickCount: 3 })
await pickFont('Arial')
const listItem = await item.evaluate((element) => ({ font: element.querySelector('span[data-font]')?.getAttribute('data-font'), colour: getComputedStyle(element.querySelector('span') ?? element).color }))
check('changing the font in a list keeps the colour', listItem.font === 'Arial' && listItem.colour === 'rgb(17, 85, 204)', JSON.stringify(listItem))
await page.keyboard.press('End')
await page.keyboard.press('Enter')
await page.keyboard.press('Enter')

// ── A Qur'an quotation in the font chosen in the toolbar ──
await editor('ed.chain().focus().unsetAllMarks().run()')
await pickFont('Times New Roman')
const quranDialogFont = await insertBlock('Qur’an quotation', 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ', 'All praise is for Allah, Lord of the worlds.')
check('the Qur’an dialog shows the font chosen in the toolbar', quranDialogFont.includes('Times New Roman'), quranDialogFont)
const quran = await page.evaluate(() => {
  const block = [...document.querySelectorAll('.note-pane:not([hidden]) .ib[data-islamic="quran"]')].pop()
  const span = block.querySelector('.ib-arabic span[data-font]')
  return { font: span?.getAttribute('data-font'), style: getComputedStyle(block.querySelector('.ib-arabic')).fontFamily }
})
check('a Qur’an quotation is written in the font chosen in the toolbar', quran.font === 'Times New Roman', JSON.stringify(quran))
check('Qur’an quotations no longer default to Amiri Quran', !quran.style.includes('Amiri Quran'), quran.style)
await toEnd()

// ── Shaded box: ready-made colours plus any colour, in the right-hand panel ──
await editor('ed.chain().focus().insertContent("<p>Boxed text</p>").run()')
await page.click('.note-pane:visible button[title^="Shaded box"]')
await page.waitForTimeout(250)
check('the shaded box options are in the right-hand panel', await page.locator('.note-pane:visible .block-panel').isVisible())
check('…with the ready-made colours', (await page.locator('.block-panel .bp-swatches .color-swatch').count()) === 6)
await page.locator('.block-panel .color-swatch[data-color="#fff8e1"]').click()
check('a ready-made colour colours the box', (await page.locator('.note-pane:visible .callout').last().getAttribute('data-color')) === '#fff8e1')
await page.locator('.block-panel input[type="color"]').fill('#d0e8ff')
await page.waitForTimeout(200)
check('any other colour can be picked', (await page.locator('.note-pane:visible .callout').last().getAttribute('data-color')) === '#d0e8ff')
await page.locator('.block-panel .icon-btn', { hasText: 'Remove box' }).click()
check('the box can be removed from the panel', (await page.locator('.note-pane:visible .callout').count()) === 0)

// ── A scholar quotation: the name is written in the text, the source is the only detail ──
await toEnd()
await page.click('.note-pane:visible button[title^="Scholar quotation"]')
await page.waitForSelector('.dialog')
const dialogLabels = await page.locator('.dialog .form-label').allInnerTexts()
check('the scholar dialog has no separate name or honorific', !dialogLabels.some((label) => /^(Scholar|Honorific)$/.test(label.trim())), dialogLabels.join(' | '))
await page.locator('.dialog textarea').first().fill('قال الشيخ ابن عثيمين رحمه اللّٰه: العلم قبل القول والعمل')
await page.locator('.dialog textarea').nth(1).fill('Shaykh Ibn ʿUthaymīn said: “Knowledge comes before speech and action.”')
await page.locator('.dialog input[dir="auto"]').last().fill('Sharḥ Thalāthat al-Uṣūl')
await page.click('.dialog .btn.primary')
await page.waitForTimeout(400)
const scholar = await page.evaluate(() => {
  const block = [...document.querySelectorAll('.note-pane:not([hidden]) .ib[data-islamic="scholar"]')].pop()
  const style = getComputedStyle(block)
  const reference = block.querySelector('.ib-ref')
  return { line: style.borderInlineStartWidth, reference: reference.textContent, italic: getComputedStyle(reference).fontStyle, translationItalic: getComputedStyle(block.querySelector('.ib-translation')).fontStyle }
})
check('a scholar quotation has no blue side line', scholar.line === '0px', JSON.stringify(scholar))
check('its source is the reference, in brackets', scholar.reference === '(Sharḥ Thalāthat al-Uṣūl)', scholar.reference)
check('nothing in it is italic', scholar.italic === 'normal' && scholar.translationItalic === 'normal', JSON.stringify(scholar))

// The strip comes back each time the cursor returns to a block.
await page.locator('.note-pane:visible .ib[data-islamic="quran"] .ib-translation').last().click()
await page.waitForTimeout(150)
check('the Qur’an block shows its options', (await page.locator('.block-panel').innerText()).toLowerCase().includes('qur’an'))
await page.locator('.note-pane:visible .note-content > p').first().click()
await page.waitForTimeout(150)
check('…which go away outside the block', (await page.locator('.block-panel:not([data-leaving])').count()) === 0)
await page.locator('.note-pane:visible .ib[data-islamic="quran"] .ib-arabic').last().click()
await page.waitForTimeout(150)
check('…and come back inside it', (await page.locator('.block-panel').count()) === 1)
await page.locator('.block-panel .icon-btn', { hasText: 'Edit details' }).click()
await page.waitForSelector('.dialog')
check('Edit details opens the Qur’an details', (await page.locator('.dialog select').count()) >= 1)
await page.keyboard.press('Escape')
await page.waitForTimeout(200)

// ── Pasting Arabic copied from Google Docs keeps the marks on the name of Allah ──
await toEnd()
await page.evaluate(() => {
  const target = document.querySelector('.note-pane:not([hidden]) .note-content')
  const data = new DataTransfer()
  data.setData('text/html', '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="rtl"><span style="font-size:11pt;font-family:Arial;">قال الله تعالى، والحمد لله، بسم الله، اللهم اغفر لنا، اللَّهِ</span></p></b>')
  data.setData('text/plain', 'قال الله تعالى، والحمد لله، بسم الله، اللهم اغفر لنا، اللَّهِ')
  target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
})
await page.waitForTimeout(300)
const pasted = await editor('return ed.state.doc.textContent')
check('pasted “الله” gets its shadda and small alif', pasted.includes('قال اللّٰه تعالى') && pasted.includes('والحمد للّٰه') && pasted.includes('بسم اللّٰه') && pasted.includes('اللّٰهم'), pasted.slice(-80))
check('…and a name already written with marks is left as it was', pasted.includes('اللَّهِ'))

// ── The caret beside a horizontal line ──
await toEnd()
await editor('ed.chain().focus().insertContent("<p>Above the line</p>").setHorizontalRule().insertContent("<p>Below the line</p>").run()')
const line = page.locator('.note-pane:visible .note-content hr').last()
const box = await line.boundingBox()
const lineCount = () => page.locator('.note-pane:visible .note-content hr').count()
const before = await lineCount()
await page.mouse.click(box.x + box.width - 30, box.y + box.height / 2)
check('clicking the right half of a line puts the caret after it', (await editor('return ed.state.selection.toJSON()')).side === 'after')
check('…and draws the caret there', await line.evaluate((element) => element.classList.contains('line-caret-after') && getComputedStyle(element, '::after').content !== 'none'))
await page.keyboard.type('After')
check('typing there starts a new line after the line', await editor('let found = false; ed.state.doc.forEach((node, _o, index) => { if (node.type.name === "horizontalRule" && ed.state.doc.child(index + 1)?.textContent === "After") found = true }); return found'))
await page.mouse.click(box.x + 30, box.y + box.height / 2)
check('clicking the left half puts the caret before it', (await editor('return ed.state.selection.toJSON()')).side === 'before')
await page.keyboard.press('Enter')
check('Enter there moves the line down', await editor('let found = false; ed.state.doc.forEach((node, _o, index) => { if (node.type.name === "horizontalRule" && ed.state.doc.child(index - 1)?.content.size === 0 && ed.state.doc.child(index - 2)?.textContent === "Above the line") found = true }); return found'))
const moved = await line.boundingBox()
await page.mouse.click(moved.x + moved.width - 30, moved.y + moved.height / 2)
await page.keyboard.press('Backspace')
check('Backspace after the line deletes it', (await lineCount()) === before - 1)
await page.keyboard.press('Control+z')
check('…and undo brings it back', (await lineCount()) === before)
await line.dblclick()
check('double-clicking the line selects it', await line.evaluate((element) => element.classList.contains('ProseMirror-selectednode')))

check('no errors', errors.length === 0, errors.join(' | '))
await shot(page, '98-blocks')
await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
