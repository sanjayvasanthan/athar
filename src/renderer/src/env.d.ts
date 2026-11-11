/// <reference types="vite/client" />
import type { AtharApi, AtharEvent } from '@shared/ipc'

declare global {
  interface Window {
    athar: {
      api: AtharApi
      onEvent(listener: (event: AtharEvent) => void): () => void
      pathForFile(file: File): string
    }
  }
}

export {}
