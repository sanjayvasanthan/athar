// Athar 1.5: the window comes back by itself after a crash, a start-up problem is explained instead of leaving a
// spinner, backups remember when they were made, and an earlier version of a note is found by search once restored.
import { mkdirSync, renameSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { check, failureCount, launch, outDir, passWelcome, shot } from './harness.mjs'

const dataDir = join(outDir, 'recovery-data')
let { app, page } = await launch({ dataDir })
await passWelcome(page)
await page.waitForTimeout(1500)
const toasts = () => page.locator('.toast').allInnerTexts().then((all) => all.join(' | '))

// ── Backups ──
const backupDir = join(outDir, 'recovery-backups')
mkdirSync(backupDir, { recursive: true })
await page.evaluate(async (dir) => {
  const settings = await window.athar.api.getSettings()
  await window.athar.api.saveSettings({ ...settings, backup: { ...settings.backup, folder: dir } })
}, backupDir)
const times = await page.evaluate(async () => {
  const stale = await window.athar.api.getSettings()
  await window.athar.api.createBackup()
  const { backup } = await window.athar.api.getSettings()
  await window.athar.api.saveSettings(stale)
  return [backup.lastBackupAt, (await window.athar.api.getSettings()).backup.lastBackupAt]
})
check('the time of the last backup is kept when settings are saved after it', !!times[0] && times[0] === times[1], times.join())

// ── Crash ──
await page.evaluate(async () => {
  const item = await window.athar.api.createNote(null, 'Kept safe', null)
  window.name = item.id
})
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer())
const back = await (async () => {
  for (let i = 0; i < 60; i++) {
    await new Promise((done) => setTimeout(done, 250))
    const text = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`document.querySelector('.tree-row')?.innerText + ' ~ ' + [...document.querySelectorAll('.toast')].map((t) => t.innerText).join()`)).catch(() => '')
    if (text.includes('Kept safe') && text.includes('opened again')) return text
  }
  return ''
})()
check('after a crash the window comes back with the library, and says what happened', !!back, back)
await app.close().catch(() => undefined)

// ── A library list that cannot be read at start ──
const index = join(dataDir, 'Library', 'index.json')
renameSync(index, `${index}.aside`)
mkdirSync(index)
;({ app, page } = await launch({ fresh: false, dataDir }))
await page.waitForSelector('.empty-state[role="alert"]', { timeout: 20000 }).catch(() => undefined)
const said = await page.locator('.empty-state[role="alert"]').innerText().catch(() => '')
check('a start-up problem is explained', /could not start/i.test(said) && /Try again/.test(said), said)
await page.waitForTimeout(400)
await shot(page, '25-start-problem')
rmdirSync(index)
renameSync(`${index}.aside`, index)
await page.locator('.empty-state .btn.primary').click()
await page.waitForSelector('.tree-row', { timeout: 8000 }).catch(() => undefined)
check('Try again starts normally once it can be read', (await page.locator('.tree-row').count()) >= 1, await toasts())
await app.close()
console.log(failureCount() ? `${failureCount()} failed` : 'all good')
process.exit(failureCount() ? 1 : 0)
