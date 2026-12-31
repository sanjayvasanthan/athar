// Athar 1.5: the Galaxy look (moving stars, a faint ripple of star specks on click, a faint library edge), the library's
// small effects in each look, the cursor on dark pages, fonts shown in the interface's own script, and the
// introduction no longer saying notes are written "in Arabic and English".
import { join } from 'node:path'
import { check, failureCount, launch, outDir, shot } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'galaxy-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const becomes = (key, value) => page.waitForFunction(([k, v]) => document.documentElement.dataset[k] === v, [key, value], { timeout: 3000 }).then(() => true, () => false)
/** How much is drawn on a canvas (a sum of sampled alpha), or null when there is none. */
const drawn = (selector) =>
  page.evaluate((selector) => new Promise((done) => requestAnimationFrame(() => {
    const canvas = document.querySelector(selector)
    if (!canvas || !canvas.width) return done(null)
    const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')
    copy.drawImage(canvas, 0, 0)
    const data = copy.getImageData(0, 0, canvas.width, canvas.height).data
    let sum = 0
    for (let i = 3; i < data.length; i += 4 * 53) sum += data[i]
    done(sum)
  })), selector)

/** The strongest alpha (0 to 255) anywhere on a canvas. */
const strongest = (selector) =>
  page.evaluate((selector) => new Promise((done) => requestAnimationFrame(() => {
    const canvas = document.querySelector(selector)
    if (!canvas || !canvas.width) return done(0)
    // Copied within a frame, just after the app has drawn it: the graphics card keeps no picture for later.
    const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')
    copy.drawImage(canvas, 0, 0)
    const data = copy.getImageData(0, 0, canvas.width, canvas.height).data
    let most = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > most) most = data[i]
    done(most)
  })), selector)

// ── The introduction ──
await page.waitForSelector('.onboarding .ob-step')
const introText = await page.locator('.onboarding').innerText()
check('the introduction no longer mentions Arabic and English', !/Arabic (and|&) English/.test(introText), introText.slice(0, 80))
check('the introduction no longer shows the row of feature tags', (await page.locator('.onboarding .feature-row, .onboarding .feature').count()) === 0)
for (let step = 0; step < 6 && !(await page.locator('.look-card').count()); step++) {
  await page.click('.onboarding .btn.primary')
  await page.waitForTimeout(450)
}
check('three looks are offered', (await page.locator('.look-card').allInnerTexts()).map((text) => text.trim()).join('|') === 'Classic|Ripple|Galaxy')
await page.locator('.look-card', { hasText: 'Galaxy' }).click()
check('choosing Galaxy applies it', await becomes('look', 'galaxy'))
await page.waitForTimeout(400)
const starsA = await drawn('.onboarding canvas.star-field')
await page.waitForTimeout(700)
const starsB = await drawn('.onboarding canvas.star-field')
check('stars are drawn behind the introduction', !!starsA, String(starsA))
check('…and they twinkle and drift', starsA !== starsB, `${starsA} → ${starsB}`)
check('no Ripple rings in Galaxy', (await page.locator('canvas.ripple-rings').count()) === 0)
check('the Galaxy card shows a ring of dots', (await page.locator('.look-card .preview.look-galaxy .stars svg circle').count()) === 11)
await page.mouse.click(260, 220)
await page.waitForTimeout(330)
check('a click sends out specks of starlight', (await strongest('canvas.click-stars')) > 0)
check('…faint ones that do not stand out', (await strongest('canvas.click-stars')) < 150, String(await strongest('canvas.click-stars')))
check('…not Ripple’s rings', (await page.locator('.click-ripples').count()) === 0)
await shot(page, '70-galaxy-intro-click')
await page.waitForTimeout(1700)
check('…which fades away completely', (await strongest('canvas.click-stars')) === 0)
await page.click('.onboarding .btn.primary')
await page.waitForSelector('.onboarding', { state: 'detached' })
await page.waitForTimeout(500)

// ── The window among the stars, and the library's edge ──
const sky = await page.evaluate(() => getComputedStyle(document.querySelector('.app')).backgroundImage)
check('the whole window sits on a starry sky', sky.split('radial-gradient').length > 6, sky.slice(0, 80))
const edge = await page.evaluate(() => {
  const style = getComputedStyle(document.querySelector('.sidebar-resizer'), '::before')
  return { content: style.content, width: style.width }
})
check('the library’s edge is a faint line of starlight', edge.content !== 'none' && edge.width === '1px', JSON.stringify(edge))
const veil = await page.evaluate(() => getComputedStyle(document.querySelector('.sidebar')).backgroundImage)
check('the library is a see-through veil that thins out to nothing at its edge', veil.startsWith('linear-gradient') && /(rgba\(0, 0, 0, 0\)|transparent)\)$/.test(veil), veil)
check('stars twinkle in the library', (await page.evaluate(() => getComputedStyle(document.querySelector('.sidebar'), '::before').animationName)) === 'athar-library-twinkle')
check('stars move on the Welcome screen', !!(await drawn('.welcome-pane canvas.star-field')))

// ── A note: nothing on the page itself; the cursor on a dark page ──
await page.click('.sidebar button[title^="New note"]')
await page.waitForTimeout(400)
await page.keyboard.press('Escape')
const content = page.locator('.note-pane:visible .note-content')
await page.waitForTimeout(1800)
await content.click()
await page.waitForTimeout(500)
check('a click on the page draws nothing', (await strongest('canvas.click-stars')) === 0)
check('the cursor is black on a white page', (await content.evaluate((element) => getComputedStyle(element).caretColor)) === 'rgb(0, 0, 0)')
await page.click('.note-pane:visible button[title="Page colour"]')
await page.locator('.page-color-menu input[type="color"]').evaluate((input) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  set.call(input, '#1b2233')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
})
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
check('the cursor turns white on a dark page', (await content.evaluate((element) => getComputedStyle(element).caretColor)) === 'rgb(255, 255, 255)', await content.evaluate((element) => getComputedStyle(element).caretColor))
await page.keyboard.press('Control+z')
await page.waitForTimeout(500)
check('…and back to black when the page is light again', (await content.evaluate((element) => getComputedStyle(element).caretColor)) === 'rgb(0, 0, 0)')

// ── The library's small effects in each look ──
await page.locator('.tree-row').first().click()
await page.waitForTimeout(300)
const rowEffect = (pseudo, property = 'animationName') =>
  page.evaluate(([pseudo, property]) => getComputedStyle(document.querySelector('.tree-row.selected'), pseudo)[property], [pseudo, property])
check('Galaxy: the chosen row carries a twinkling star', (await rowEffect('::after')) === 'athar-row-star')
const setLook = async (name) => {
  await page.keyboard.press('Control+,')
  await page.waitForSelector('.dialog')
  await page.locator('.dialog .settings-nav button').first().click()
  await page.locator('.dialog .segmented button', { hasText: name }).click()
  await becomes('look', name.toLowerCase())
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}
await setLook('Ripple')
const panel = (pseudo) => page.evaluate((pseudo) => getComputedStyle(document.querySelector('.sidebar'), pseudo).animationName, pseudo)
check('Ripple: nothing moves by itself in the library', (await panel('::before')) === 'none' && (await panel('::after')) === 'none')
{
  const box = await page.locator('.sidebar').boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 160)
  check('Ripple: a click in the library ripples', (await page.locator('.click-ripples .click-ripple').count()) >= 1)
  await page.locator('.tree-row').first().click()
  await page.waitForTimeout(300)
}
check('Ripple: the chosen row breathes gently', await page.evaluate(() => document.querySelector('.tree-row.selected').getAnimations().some((effect) => effect.animationName === 'athar-row-breathe' && effect.playState === 'running')))
check('Ripple: a glow swells from a row under the pointer', (await page.evaluate(() => getComputedStyle(document.querySelector('.tree-row'), '::before').content)) !== 'none')
await setLook('Classic')
check('Classic: the chosen row’s accent bar grows in', (await rowEffect('::after')) === 'athar-row-bar')
check('Classic: a sheen passes across a row under the pointer', (await page.evaluate(() => getComputedStyle(document.querySelector('.tree-row'), '::before').backgroundImage)).includes('linear-gradient'))
check('Classic: nothing moves by itself in the library', (await panel('::before')) === 'none' && (await panel('::after')) === 'none')
check('Classic: no star canvases', (await page.locator('canvas.star-field, canvas.click-stars').count()) === 0)

// ── Sharp at the screen's own resolution, at the screen's own pace, and still while a document is open ──
if (process.platform === 'win32') check('the window keeps the pace of the screen it is on', (await app.evaluate(({ app }) => app.commandLine.getSwitchValue('enable-features'))).includes('UseCompositorClockVSyncInterval'))
for (const look of ['Classic', 'Ripple']) {
  await setLook(look)
  const back = await page.evaluate(async () => {
    const canvas = document.querySelector('.app-body > canvas.backdrop')
    if (!canvas) return null
    const gl = canvas.getContext('webgl')
    const real = gl.drawArrays
    let drawn = 0
    gl.drawArrays = function (...args) { drawn++; return real.apply(this, args) }
    await new Promise((done) => setTimeout(done, 400))
    delete gl.drawArrays
    return { sharp: canvas.width === Math.round(canvas.getBoundingClientRect().width * devicePixelRatio), open: !!document.querySelector('.doc-tab'), drawn }
  })
  check(`${look}: the background is drawn at the screen’s full resolution`, !!back?.sharp, JSON.stringify(back))
  check(`${look}: nothing is redrawn behind an open document`, !!back?.open && back.drawn === 0, JSON.stringify(back))
}

// ── The library's edge, and the chosen file once its tab is closed ──
for (const look of ['Classic', 'Ripple']) {
  await setLook(look)
  const line = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.sidebar-resizer'), '::before')
    return { content: style.content, width: style.width, image: style.backgroundImage }
  })
  check(`${look}: the library’s edge is the same faint line as in Galaxy`, line.content !== 'none' && line.width === '1px' && line.image.includes('0.16'), JSON.stringify(line))
}
{
  const chosen = () => page.locator('.tree-row.selected').allInnerTexts().then((all) => all.map((text) => text.trim()).join('|'))
  await page.click('.sidebar button[title^="New note"]')
  await page.waitForTimeout(400)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const second = await chosen()
  const tabs = await page.locator('.doc-tab').count()
  await page.locator('.dv-active-tab .doc-tab .close').click()
  await page.waitForTimeout(500)
  const first = await chosen()
  check('closing a note chooses the one still open in the library', tabs === 2 && first !== '' && first !== second, `${second} → ${first}`)
  await page.locator('.doc-tab .close').last().click()
  await page.waitForTimeout(500)
  check('closing the last note leaves nothing chosen in the library', (await chosen()) === '', await chosen())
}

// ── Closing the last tab: the Welcome background is in place from the start and never moves ──
for (const look of ['Classic', 'Ripple', 'Galaxy']) {
  await setLook(look)
  if (!(await page.locator('.note-pane').count())) {
    await page.click('.sidebar button[title^="New note"]')
    await page.waitForTimeout(400)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
  }
  const seen = page.evaluate(
    () =>
      new Promise((done) => {
        const boxes = new Set()
        const backs = new Set()
        let uncovered = 0
        const end = performance.now() + 900
        const tick = () => {
          const back = document.querySelector('.welcome-back')
          if (back) {
            const { top, left, width, height } = back.getBoundingClientRect()
            boxes.add([top, left, width, height].map(Math.round).join(','))
            backs.add(back)
          } else if (document.querySelector('.panel-closing')) uncovered++
          if (performance.now() < end) requestAnimationFrame(tick)
          else {
            const dock = document.querySelector('.app-body').getBoundingClientRect()
            done({ boxes: [...boxes], backs: backs.size, uncovered, dock: [dock.top, dock.left, dock.width, dock.height].map(Math.round).join(',') })
          }
        }
        tick()
      })
  )
  await page.locator('.doc-tab .close').last().click()
  const result = await seen
  check(`${look}: closing the last tab uncovers one background that never moves`, result.boxes.length === 1 && result.boxes[0] === result.dock && result.backs === 1 && result.uncovered <= 1, JSON.stringify(result))
}
await setLook('Classic')
await page.click('.sidebar button[title^="New note"]')
await page.waitForTimeout(400)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
check('opening a note takes the Welcome background away', (await page.locator('.welcome-back').count()) === 0)

// ── Fonts in the interface's own script ──
await page.locator('.note-pane .tb-font').click()
check('in English, fonts show their names only', (await page.locator('.font-menu .font-sample').count()) === 0)
await page.keyboard.press('Escape')
await page.keyboard.press('Control+,')
await page.waitForSelector('.dialog')
await page.locator('.dialog .settings-nav button').first().click()
await page.locator('.dialog select').filter({ has: page.locator('option[value="ar"]') }).selectOption('ar')
await page.waitForFunction(() => document.documentElement.dir === 'rtl', null, { timeout: 5000 }).catch(() => {})
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
await page.locator('.note-pane .tb-font').click()
const samples = await page.locator('.font-menu .font-sample').allInnerTexts()
check('in Arabic, each font also shows a few Arabic words in that font', samples.length > 5 && samples.every((text) => text === 'العلم قبل القول'), `${samples.length} ${samples[0]}`)
check('…beside its real name', (await page.locator('.font-menu .font-item', { hasText: 'Calibri' }).count()) >= 1)
await shot(page, '71-fonts-arabic')
await page.keyboard.press('Escape')

// ── The methodology follows the interface language ──
await page.keyboard.press('Control+,')
await page.waitForSelector('.dialog')
await page.locator('.dialog .settings-nav button').last().click()
await page.waitForSelector('.about .methodology')
const methodology = (await page.locator('.about .methodology').textContent()) ?? ''
check('in Arabic, About shows the methodology in Arabic', methodology === 'منهجنا الإسلامي هو اتباع القرآن والسنة على فهم السلف.', methodology)
await shot(page, '72-methodology-arabic')
await page.keyboard.press('Escape')

check('no page errors', errors.length === 0, errors.join(' | '))
await app.close()
console.log(failureCount() ? `\n${failureCount()} check(s) failed` : '\nall galaxy checks passed')
process.exit(failureCount() ? 1 : 0)
