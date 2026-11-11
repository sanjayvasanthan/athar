/**
 * Test helper: renders the pages of a PDF to JPEG images so exports can be
 * inspected visually.
 *
 *   npx electron tests/tools/render-pdf/main.cjs <file.pdf> <output folder> [max pages]
 */
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const args = process.argv.slice(process.argv.findIndex((arg) => arg.endsWith('main.cjs')) + 1)
const [pdfPath, outDir, maxPages = '50'] = args
const pdfjsDir = path.join(__dirname, '..', '..', '..', 'node_modules', 'pdfjs-dist')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  fs.mkdirSync(outDir, { recursive: true })
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false } })
  ipcMain.on('page', (_event, number, dataUrl, text) => {
    const name = 'page-' + String(number).padStart(3, '0')
    fs.writeFileSync(path.join(outDir, name + '.jpg'), Buffer.from(dataUrl.split(',')[1], 'base64'))
    fs.writeFileSync(path.join(outDir, name + '.txt'), text)
  })
  ipcMain.on('log', (_event, message) => console.log(message))
  win.webContents.on('console-message', (event) => { if (event.level === 'error' || event.level === 3) console.log('CONSOLE', event.message) })
  ipcMain.on('done', () => app.quit())
  setTimeout(() => {
    console.log('TIMEOUT')
    app.quit()
  }, 180000)
  await win.loadFile(path.join(__dirname, 'page.html'), { query: { pdf: path.resolve(pdfPath), pdfjs: pdfjsDir, max: maxPages } })
})
