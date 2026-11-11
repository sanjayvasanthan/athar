import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = resolve(__dirname, 'src/shared')

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared } }
  },
  preload: {
    resolve: { alias: { '@shared': shared } }
  },
  renderer: {
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src/renderer/src'),
        '@shared': shared
      }
    },
    plugins: [
      react(),
      {
        // A strict Content-Security-Policy for the packaged app. (The dev server
        // needs inline scripts for hot reload, so it is only added to builds.)
        name: 'athar-csp',
        transformIndexHtml(html, ctx) {
          if (ctx.server) return html
          const csp = [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "font-src 'self' data:",
            "connect-src 'self' athar-pdf: blob: data:",
            "worker-src 'self' blob:",
            "object-src 'none'",
            "base-uri 'none'"
          ].join('; ')
          return html.replace('<!--csp-->', `<meta http-equiv="Content-Security-Policy" content="${csp}" />`)
        }
      }
    ],
    build: {
      chunkSizeWarningLimit: 4000
    }
  }
})
