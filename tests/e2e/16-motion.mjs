// The 1.3 look: the introduction's steps slide, the library slides open and closed, the chosen tab is tinted
// (no line), the window is flush (no dividing lines), chosen and hovered things carry an L-shaped shadow.
import { join } from 'node:path'
import { check, failureCount, launch, outDir } from './harness.mjs'

const { app, page } = await launch({ dataDir: join(outDir, 'motion-data') })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

// ── The introduction: steps slide in from the side they come from, and it fades away at the end ──
await page.waitForSelector('.onboarding .ob-step')
const step = () => page.evaluate(() => {
  const element = document.querySelector('.onboarding .ob-step')
  return { direction: element.classList.contains('back') ? 'back' : 'forward', animation: getComputedStyle(element).animationName }
})
await page.click('.onboarding .btn.primary')
const forward = await step()
check('Continue slides the next step in from the right', forward.direction === 'forward' && forward.animation === 'athar-step-from-right', JSON.stringify(forward))
await page.click('.onboarding .btn.ghost')
const back = await step()
check('Back slides the previous step in from the left', back.direction === 'back' && back.animation === 'athar-step-from-left', JSON.stringify(back))
await page.click('.onboarding .btn.primary')
await page.click('.onboarding .btn.primary')
await page.click('.onboarding .btn.primary')

// ── The colour step: choosing pink turns the interface and the logo pink, live ──
const look = () =>
  page.evaluate(() => ({
    accent: document.documentElement.dataset.accent,
    colour: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    logo: getComputedStyle(document.querySelector('.onboarding svg stop')).stopColor
  }))
const blue = await look()
check('the colour step starts on blue, with a blue logo', blue.accent === 'blue' && blue.colour === '#5bb8f5' && blue.logo === 'rgb(142, 212, 255)', JSON.stringify(blue))
await page.locator('.onboarding .theme-card', { hasText: 'Pink' }).click()
await page.waitForTimeout(200)
const pink = await look()
check('choosing pink turns the interface pink', pink.accent === 'pink' && pink.colour === '#f27db5', JSON.stringify(pink))
check('…and the logo pink', pink.logo === 'rgb(255, 179, 216)', JSON.stringify(pink))
const windowColour = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())
check('the window behind the app keeps its theme colour', windowColour.toLowerCase().startsWith('#ffffff'), windowColour)
await page.locator('.onboarding .theme-card', { hasText: 'Blue' }).click()
await page.waitForTimeout(200)
check('choosing blue again turns it back', (await look()).accent === 'blue')

// On past the look step (Classic or Ripple), the last one, then finish.
await page.click('.onboarding .btn.primary')
await page.waitForSelector('.onboarding .look-card')
await page.click('.onboarding .btn.primary')
await page.waitForTimeout(60)
check('finishing fades the introduction away…', await page.evaluate(() => getComputedStyle(document.querySelector('.onboarding.leaving')).animationName === 'athar-leave'))
await page.waitForSelector('.onboarding', { state: 'detached' })
check('…and then it is gone', (await page.locator('.onboarding').count()) === 0)

await page.click('.welcome-pane .btn.primary')
await page.waitForSelector('.note-content')
await page.keyboard.press('Escape')

const shellWidth = () => page.evaluate(() => document.querySelector('.sidebar-shell').getBoundingClientRect().width)
const toggle = page.locator('.titlebar button[title^="Show or hide the library"]')
const open = await shellWidth()
check('the library starts open', open >= 200, String(open))

// ── Closing slides it shut ──
await toggle.click()
await page.waitForTimeout(90)
const midway = await shellWidth()
check('closing the library animates (part-way after 90 ms)', midway > 5 && midway < open - 5, `${midway} of ${open}`)
await page.waitForTimeout(500)
check('…and ends fully closed', (await shellWidth()) === 0)
check('a closed library cannot be clicked or tabbed into', await page.evaluate(() => document.querySelector('.sidebar-shell').hasAttribute('inert')))
check('the documents take the freed space', await page.evaluate(() => document.querySelector('.workspace').getBoundingClientRect().left < 20))

// ── Opening slides it back ──
await toggle.click()
await page.waitForTimeout(90)
const opening = await shellWidth()
check('opening the library animates too', opening > 5 && opening < open - 5, `${opening} of ${open}`)
await page.waitForTimeout(500)
check('…and it returns to its full width', Math.abs((await shellWidth()) - open) < 1)
check('the open library can be used again', !(await page.evaluate(() => document.querySelector('.sidebar-shell').hasAttribute('inert'))))
await page.click('.sidebar button[title^="New note"]')
await page.waitForFunction(() => document.querySelectorAll('.dv-tab').length === 2)

// ── The chosen tab is tinted, with no line ──
const tabs = await page.evaluate(() =>
  [...document.querySelectorAll('.dv-tab')].map((tab) => ({
    active: tab.classList.contains('dv-active-tab'),
    background: getComputedStyle(tab).backgroundColor,
    line: getComputedStyle(tab.querySelector('.doc-tab'), '::after').display
  }))
)
const active = tabs.find((tab) => tab.active)
const other = tabs.find((tab) => !tab.active)
check('the chosen tab has a different (tinted) background', active && other && active.background !== other.background, JSON.stringify(tabs))
check('the chosen tab has no line', active?.line === 'none', active?.line)

// ── Flush: the title bar flows into the library and the tab bar, with no lines between ──
const flush = await page.evaluate(() => {
  const style = (selector) => getComputedStyle(document.querySelector(selector))
  return {
    titleLine: style('.titlebar').borderBottomWidth,
    sidebarLine: style('.sidebar').borderRightWidth,
    tabsLine: style('.dv-tabs-and-actions-container').borderBottomWidth,
    titleColour: style('.titlebar').backgroundColor,
    tabBarColour: style('.dv-tabs-and-actions-container').backgroundImage,
    sidebarTop: getComputedStyle(document.querySelector('.sidebar'), '::before').backgroundImage,
    lineElement: !!document.querySelector('.titlebar-line')
  }
})
check('no line under the title bar', flush.titleLine === '0px' && !flush.lineElement, JSON.stringify(flush))
check('no line beside the library or under the tabs', flush.sidebarLine === '0px' && flush.tabsLine === '0px', JSON.stringify(flush))
check('the tab bar eases from clear, beside the library, into the title bar’s colour', flush.tabBarColour.startsWith('linear-gradient(90deg, rgba(0, 0, 0, 0)') && flush.tabBarColour.includes(flush.titleColour), `${flush.titleColour} vs ${flush.tabBarColour}`)
check('the library starts from that same colour', flush.sidebarTop.startsWith(`linear-gradient(${flush.titleColour}`), flush.sidebarTop)

// ── The chosen file: a blue L-shaped shadow at its bottom-left, no bar ──
await page.waitForTimeout(450) // a colour change cross-fades first
const selected = await page.evaluate(() => getComputedStyle(document.querySelector('.tree-row.selected')).boxShadow)
check('the chosen file has an L shadow (down and to the left), not an inset bar', /-2px 2px 0px 0px/.test(selected) && !selected.includes('inset'), selected)

// ── Dropping onto the library never lights up the whole box ──
const dropRoot = await page.evaluate(() => getComputedStyle(document.querySelector('.sidebar-scroll')).boxShadow)
check('the library box does not light up when something is dragged over it', dropRoot === 'none', dropRoot)

// ── Hovering a button: it turns blue, lifts and gets the corner shadow ──
const button = page.locator('.sidebar-head .icon-btn').first()
await page.mouse.move(700, 600) // away from the button, which an earlier step may have left the pointer on
await page.waitForTimeout(350)
const still = await button.evaluate((element) => getComputedStyle(element).backgroundColor)
await button.hover()
await page.waitForTimeout(350)
const hovered = await button.evaluate((element) => ({ background: getComputedStyle(element).backgroundColor, transform: getComputedStyle(element).transform, shadow: getComputedStyle(element).boxShadow }))
check('a hovered button changes colour', hovered.background !== still, `${still} → ${hovered.background}`)
check('…lifts', hovered.transform !== 'none', hovered.transform)
check('…and gets the corner shadow', hovered.shadow.includes('-2px 2px'), hovered.shadow)

// ── Dialogs: no line along the top, an L shadow instead ──
await page.click('.note-pane:visible button[title^="Ḥadīth quotation"]')
await page.waitForSelector('.dialog')
await page.waitForTimeout(350)
const dialog = await page.evaluate(() => {
  const element = document.querySelector('.dialog')
  return { before: getComputedStyle(element, '::before').content, shadow: getComputedStyle(element).boxShadow }
})
check('a dialog has no line along its top', dialog.before === 'none', dialog.before)
check('…and has the corner shadow', /-5px 5px 0px -1px/.test(dialog.shadow), dialog.shadow)
await page.keyboard.press('Escape')

// ── Making a pane: the document fades in there (opacity only; panes never animate their size, see 17-panes) ──
await page.evaluate(() => document.querySelector('.titlebar').click())
await page.locator('.dock-actions button').first().click()
await page.waitForTimeout(60)
const pane = await page.evaluate(() => {
  const arriving = document.querySelector('.dock-panel.pane-arrive')
  return { arriving: !!arriving, animation: arriving ? getComputedStyle(arriving).animationName : null, paneTransition: getComputedStyle(document.querySelector('.dv-split-view-container > .dv-view-container > .dv-view')).transitionDuration }
})
check('the document moved to a new pane fades in', pane.arriving && pane.animation === 'athar-fade-in', JSON.stringify(pane))
check('…and the panes themselves do not animate their size', pane.paneTransition.split(',').every((part) => parseFloat(part) === 0), JSON.stringify(pane))
await page.waitForTimeout(600)
check('two panes now', (await page.locator('.dv-groupview').count()) === 2)

// ── The Islamic tools row and the ruler slide away and back (the ^ button, and editing a page's header) ──
const rowHeight = () => page.evaluate(() => Math.round(document.querySelector('.note-pane:not([hidden]) .islamic-row').closest('.collapse').getBoundingClientRect().height))
const rulerHeight = () => page.evaluate(() => Math.round(document.querySelector('.note-pane:not([hidden]) .ruler').closest('.collapse').getBoundingClientRect().height))
const fullRow = await rowHeight()
const fullRuler = await rulerHeight()
await page.click('.note-pane:visible button[title^="Hide the Islamic tools"]')
await page.waitForTimeout(90)
const midRow = await rowHeight()
check('hiding the tools slides them up (part-way after 90 ms)', midRow > 2 && midRow < fullRow - 2, `${midRow} of ${fullRow}`)
await page.waitForTimeout(450)
check('…until they are gone, with the ruler', (await rowHeight()) === 0 && (await rulerHeight()) === 0)
await page.click('.note-pane:visible button[title^="Show the Islamic tools"]')
await page.waitForTimeout(90)
const rowOpening = await rowHeight()
check('showing them slides them back down', rowOpening > 2 && rowOpening < fullRow - 2, `${rowOpening} of ${fullRow}`)
await page.waitForTimeout(450)
check('…to their full height', (await rowHeight()) === fullRow && (await rulerHeight()) === fullRuler)
const modeButtons = await page.evaluate(() => [...document.querySelectorAll('.note-pane')].map((pane) => [...pane.querySelectorAll('button[title="Editing mode"]')].filter((button) => !button.closest('[inert]')).length))
check('the editing-mode button appears once in each note', modeButtons.every((count) => count === 1), JSON.stringify(modeButtons))
await page.locator('.note-pane:visible .hf-zone.header').first().dblclick()
await page.waitForTimeout(90)
const editingHeader = await rowHeight()
check('editing the page header slides the tools away too', editingHeader > 2 && editingHeader < fullRow - 2, `${editingHeader} of ${fullRow}`)
await page.waitForTimeout(450)
check('…all the way', (await rowHeight()) === 0)
await page.keyboard.press('Escape')
await page.waitForTimeout(500)
check('leaving the header brings them back', (await rowHeight()) === fullRow)

// ── The black theme: the ruler blends in ──
await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'black'))
await page.waitForTimeout(400)
const ruler = await page.evaluate(() => getComputedStyle(document.querySelector('.note-pane:not([hidden]) .ruler-page')).backgroundColor)
check('in the black theme the ruler is dark, not a white strip', ruler !== 'rgb(255, 255, 255)', ruler)

check('no page errors', errors.length === 0, errors.join(' | '))
await app.close()
process.exit(failureCount() ? 1 : 0)
