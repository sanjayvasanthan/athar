import { PDF_PROTOCOL } from '@shared/ipc'
import { app, protocol } from 'electron'
import { createReadStream, promises as fs } from 'node:fs'
import { join, normalize, sep } from 'node:path'
import { Readable } from 'node:stream'
import { assertId, paths } from './storage/paths'

/**
 * Serves imported PDFs to the renderer at  athar-pdf://doc/<id>, and the PDF
 * engine's own data files (character maps and standard fonts) at
 * athar-pdf://assets/….
 *
 * HTTP range requests are supported so the reader can open a very large book
 * by fetching only the pages it needs instead of loading the whole file into
 * memory first.
 */
export function registerPdfScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: PDF_PROTOCOL,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
    }
  ])
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range'
}

/** Folder holding pdf.js's cmaps/ and standard_fonts/ (bundled as extra resources when packaged). */
function assetRoot(): string {
  return app.isPackaged ? join(process.resourcesPath, 'pdfjs') : join(app.getAppPath(), 'node_modules', 'pdfjs-dist')
}

async function serveAsset(pathname: string): Promise<Response> {
  const root = assetRoot()
  const file = join(root, normalize(decodeURIComponent(pathname)))
  const allowed = [join(root, 'cmaps') + sep, join(root, 'standard_fonts') + sep]
  if (!allowed.some((prefix) => file.startsWith(prefix))) return new Response('Not found', { status: 404, headers: CORS })
  const data = await fs.readFile(file)
  return new Response(new Uint8Array(data), {
    headers: { ...CORS, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'max-age=31536000' }
  })
}

async function servePdf(request: Request, pathname: string): Promise<Response> {
  const id = assertId(pathname.replace(/^\/+/, ''))
  const file = paths.pdf(id)
  const { size } = await fs.stat(file)
  const base = { ...CORS, 'Content-Type': 'application/pdf', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '')
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    let end = range[1] && range[2] ? Number(range[2]) : size - 1
    start = Math.min(start, size - 1)
    end = Math.min(end, size - 1)
    if (start > end) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } })
    const body = Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream
    return new Response(body, {
      status: 206,
      headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) }
    })
  }

  if (request.method === 'HEAD') return new Response(null, { headers: { ...base, 'Content-Length': String(size) } })
  const body = Readable.toWeb(createReadStream(file)) as unknown as ReadableStream
  return new Response(body, { headers: { ...base, 'Content-Length': String(size) } })
}

export function handlePdfRequests(): void {
  protocol.handle(PDF_PROTOCOL, async (request) => {
    try {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
      const url = new URL(request.url)
      return url.hostname === 'assets' ? await serveAsset(url.pathname) : await servePdf(request, url.pathname)
    } catch {
      return new Response('Not found', { status: 404, headers: CORS })
    }
  })
}
