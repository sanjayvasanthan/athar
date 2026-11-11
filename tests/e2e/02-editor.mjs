import { check, failureCount, launch, passWelcome, shot } from './harness.mjs'

const { app, page } = await launch()
await passWelcome(page)

// New note
await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content', { timeout: 15000 })
await page.keyboard.press('Escape') // leave the rename field
await page.waitForTimeout(300)
const editor = page.locator('.note-content')
await editor.click()

// Title + mixed Arabic / English text
await page.selectOption('select[title="Paragraph style"]', 'h1')
await page.keyboard.type('EXPLANATION OF THE IMPORTANT LESSONS')
await page.keyboard.press('Enter')
await page.keyboard.type('Shaykh Ibn Bāz')
await page.keyboard.press('Alt+1') // honorific shortcut
await page.keyboard.type(' starts with Bismillāhi ar-Raḥmān ar-Raḥīm - ')
await page.keyboard.insertText('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ')
await page.keyboard.press('Enter')
await page.click('button[title="Bulleted list"]')
await page.keyboard.type('When we put the name of Allah before the action, there is barakah in it')
await page.keyboard.press('Control+Alt+f')
await page.keyboard.type('Shaykh Ibn ʿUthaymīn mentions this difference')
await page.keyboard.press('Enter') // leave the footnote
await page.keyboard.press('Enter')
await page.keyboard.type('Transliteration: ḥ ṣ ḍ ṭ ẓ ʿ ā ī ū')
await page.keyboard.press('Enter')
await page.keyboard.press('Enter') // leave the list
// A fully Arabic paragraph should flow right-to-left by itself
await page.keyboard.insertText('الحمد لله رب العالمين والصلاة والسلام على نبينا محمد')
await page.keyboard.press('Enter')

// Qur'an block through the dialog
await page.click('button[title^="Qur’an quotation"]')
await page.waitForSelector('.dialog')
await page.selectOption('.dialog select', '25')
await page.fill('.dialog input[placeholder="e.g. 30"]', '30')
await page.fill('.dialog textarea[lang="ar"]', 'وَقَالَ ٱلرَّسُولُ يَـٰرَبِّ إِنَّ قَوْمِى ٱتَّخَذُوا۟ هَـٰذَا ٱلْقُرْءَانَ مَهْجُورًا')
await page.fill('.dialog textarea:not([lang])', 'And the Messenger will say: "O my Lord! Verily, my people deserted this Qur’ân."')
await page.fill('.dialog input[placeholder^="e.g. The Noble"]', 'The Noble Qur’an, al-Hilālī and Khān')
await page.click('.dialog .btn.primary')
await page.waitForSelector('.dialog', { state: 'detached' })
await page.waitForTimeout(300)

// Leave the block (Enter in the reference line exits below it), then a ḥadīth via shortcut
await page.keyboard.press('Enter')
await page.keyboard.press('Control+Alt+h')
await page.keyboard.insertText('الإِيمَانُ بِضْعٌ وَسَبْعُونَ شُعْبَةً')
await page.keyboard.press('Enter')
await page.keyboard.type('Īmān consists of over seventy branches.')
await page.keyboard.press('Enter')
await page.keyboard.type('(Ṣaḥīḥ Muslim 35)')
await page.keyboard.press('Enter')
await page.keyboard.type('Plain paragraph after the components.')
await page.waitForTimeout(1500)
await shot(page, '10-editor')

const html = await editor.innerHTML(); if (process.env.DUMP) console.log(html.slice(0, 2600))
check('title heading exists', /<h1[^>]*>EXPLANATION OF THE IMPORTANT LESSONS<\/h1>/.test(html))
check('honorific inserted with its mark', html.includes('<span class="honorific" dir="rtl" lang="ar">رحمه الله</span>'))
check('Arabic with diacritics kept intact', html.includes('بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ'))
check('transliteration characters kept', html.includes('ḥ ṣ ḍ ṭ ẓ ʿ ā ī ū'))
check('footnote created', (await page.locator('.note-content .fn').count()) === 1)
check('footnote placed on the page', (await page.locator('.note-content .fn.fn-placed').count()) === 1)
check('Qur’an block inserted', (await page.locator('.ib[data-islamic="quran"]').count()) === 1)
check('ḥadīth block inserted', (await page.locator('.ib[data-islamic="hadith"]').count()) === 1)
const ref = await page.locator('.ib[data-islamic="quran"] .ib-ref').textContent()
check('Qur’an reference generated', ref === '(25:30; T: The Noble Qur’an, al-Hilālī and Khān)', ref)
const arabicPara = page.locator('.note-content > p', { hasText: 'الحمد لله رب العالمين' })
check('Arabic paragraph is right-to-left', (await arabicPara.evaluate((el) => getComputedStyle(el).direction)) === 'rtl')
check('page is white in the black theme', (await page.locator('.page-sheet').first().evaluate((el) => getComputedStyle(el).backgroundColor)) === 'rgb(255, 255, 255)')
const saved = await page.waitForFunction(() => document.querySelector('.save-state')?.textContent === 'Saved', null, { timeout: 8000 }).then(() => true, () => false)
check('note autosaved', saved)

// Font coverage: which requested fonts actually render the transliteration letters?
const coverage = await page.evaluate(async () => {
  const sample = 'ḥṣḍṭẓʿāīūʾ'
  for (const font of ['Poppins', 'Carlito', 'Inter', 'Noto Serif', 'EB Garamond', 'Lora']) await document.fonts.load(`40px "${font}"`, sample)
  const canvas = document.createElement('canvas').getContext('2d')
  const missing = {}
  for (const font of ['Poppins', 'Carlito', 'Inter', 'Noto Serif', 'EB Garamond', 'Lora']) {
    missing[font] = [...'ḥṣḍṭẓʿāīūʾ'].filter((ch) => {
      canvas.font = `40px "${font}", monospace`
      const a = canvas.measureText(ch).width
      canvas.font = '40px monospace'
      const b = canvas.measureText(ch).width
      canvas.font = `40px "${font}", serif`
      const c = canvas.measureText(ch).width
      canvas.font = '40px serif'
      const d = canvas.measureText(ch).width
      return a === b && c === d
    }).join('')
  }
  return missing
})
console.log('  glyphs missing per font:', JSON.stringify(coverage))

await app.close()
console.log(failureCount() ? `${failureCount()} check(s) failed` : 'all checks passed')
process.exit(failureCount() ? 1 : 0)
