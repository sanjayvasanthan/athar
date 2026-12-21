/**
 * The study-notes templates (Explanation notes, Verse-by-verse notes, Review sheet) open as complete notes with
 * every part in place, and the lined shaded box they use can be switched on and off on any box.
 */
import { check, failureCount, launch, passWelcome, shot, tabsSettled } from './harness.mjs'

const { app, page } = await launch()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
await passWelcome(page)

async function fromTemplate(name) {
  await page.click('.sidebar-head button[title^="New note from template"]')
  await page.waitForSelector('.template-card')
  await page.click(`.template-card:has-text("${name}")`)
  await page.click('.dialog .btn.primary')
  await page.waitForSelector('.dialog', { state: 'detached' })
  await page.waitForSelector('.note-pane:visible .note-content')
  await tabsSettled(page)
  await page.waitForTimeout(1800)
  return page.evaluate(() => {
    const pane = [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility({ visibilityProperty: true }))
    const content = pane.querySelector('.note-content')
    const count = (selector) => content.querySelectorAll(selector).length
    return {
      text: content.textContent,
      pages: pane.querySelectorAll('.page-sheet').length,
      toc: count('.toc .toc-entry'),
      ruled: count('.callout[data-ruled]'),
      quran: count('.ib[data-islamic="quran"]'),
      hadith: count('.ib[data-islamic="hadith"]'),
      scholar: count('.ib[data-islamic="scholar"]'),
      footnotes: count('.fn'),
      tables: count('table'),
      honorifics: count('.honorific'),
      highlights: count('mark'),
      pageNumbers: [...pane.querySelectorAll('.hf-zone.footer')].map((zone) => zone.textContent.trim()).filter(Boolean).length,
      title: getComputedStyle(content.querySelector('h1') ?? content).textAlign,
      blue: [...content.querySelectorAll('span[style*="color"]')].some((span) => getComputedStyle(span).color === 'rgb(31, 92, 168)'),
      green: [...content.querySelectorAll('span[style*="color"]')].some((span) => getComputedStyle(span).color === 'rgb(56, 118, 29)'),
      quranColour: content.querySelector('.ib[data-islamic="quran"] .ib-translation') ? getComputedStyle(content.querySelector('.ib[data-islamic="quran"] .ib-translation')).color : null,
      boxLines: content.querySelector('.callout[data-ruled]') ? getComputedStyle(content.querySelector('.callout[data-ruled]')).borderTopStyle : null
    }
  })
}

// ── Explanation notes ──
const explanation = await fromTemplate('Explanation notes')
check('Explanation notes: a contents list filled from its headings', explanation.toc >= 6, JSON.stringify(explanation.toc))
check('…the Basmalah opens the note', explanation.text.startsWith('بِسْمِ'))
check('…the author’s words sit in a lined shaded box', explanation.ruled >= 2 && explanation.boxLines === 'solid', JSON.stringify(explanation))
check('…with a Qur’an block in red, a ḥadīth and a scholar’s saying', explanation.quran === 1 && explanation.hadith === 1 && explanation.scholar === 1 && explanation.quranColour === 'rgb(192, 0, 0)', JSON.stringify(explanation))
check('…the teacher’s words in blue and other comments in green, with a footnote', explanation.blue && explanation.green && explanation.footnotes >= 1, JSON.stringify(explanation))
check('…honorifics written as honorifics and key points highlighted', explanation.honorifics >= 4 && explanation.highlights >= 1, JSON.stringify(explanation))
check('…a centred title, and numbered pages', explanation.title === 'center' && explanation.pageNumbers === explanation.pages && explanation.pages >= 2, JSON.stringify(explanation))
await page.evaluate(() => [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility({ visibilityProperty: true })).querySelector('.note-scroll').scrollTo(0, 0))
await shot(page, '190-explanation-page-1')
await page.evaluate(() => {
  const pane = [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility({ visibilityProperty: true }))
  pane.querySelectorAll('.page-sheet')[1].scrollIntoView()
})
await page.waitForTimeout(400)
await shot(page, '191-explanation-page-2')

// ── Verse-by-verse notes ──
const verses = await fromTemplate('Verse-by-verse notes')
check('Verse-by-verse notes: verses in lined boxes, with a table and the full text at the end', verses.ruled >= 4 && verses.tables === 1 && verses.text.includes('The Full Text'), JSON.stringify(verses))
check('…and a contents list', verses.toc >= 6, String(verses.toc))
await page.evaluate(() => {
  const pane = [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility({ visibilityProperty: true }))
  pane.querySelectorAll('.page-sheet')[1].scrollIntoView()
})
await page.waitForTimeout(400)
await shot(page, '192-verses-page-2')

// ── Review sheet ──
const review = await fromTemplate('Review sheet')
check('Review sheet: a terms table with grey section bars and a points table', review.tables === 2, JSON.stringify(review))
const bars = await page.evaluate(() => [...document.querySelectorAll('.note-pane')].find((element) => element.checkVisibility({ visibilityProperty: true })).querySelectorAll('th[data-background="#666666"]').length)
check('…the section bars are dark grey across the table', bars === 2, String(bars))
await shot(page, '193-review')

// ── Lines above and below, on any shaded box ──
await page.locator('.note-pane:visible .callout[data-ruled] p').first().click()
await page.waitForSelector('.block-panel')
const toggle = page.locator('.block-panel button', { hasText: 'Lines above and below' })
check('the box panel offers lines above and below, switched on here', (await toggle.count()) === 1 && (await toggle.evaluate((element) => element.classList.contains('active'))))
await toggle.click()
await page.waitForTimeout(200)
check('…and switches them off', (await page.locator('.note-pane:visible .callout[data-ruled]').count()) === 0)
await toggle.click()
await page.waitForTimeout(200)
check('…and on again', (await page.locator('.note-pane:visible .callout[data-ruled]').count()) === 1)

check('no errors while opening the templates', errors.length === 0, errors.join(' | '))
await app.close()
console.log(failureCount() ? `\n${failureCount()} check(s) failed` : '\nAll study template checks passed')
process.exit(failureCount() ? 1 : 0)
