import { API_METHODS, EVENT_CHANNEL, IPC_PREFIX, type AtharApi, type AtharEvent } from '@shared/ipc'
import { contextBridge, ipcRenderer, webUtils } from 'electron'

/**
 * The only bridge between the sandboxed renderer and the main process.
 * Each API method is a thin wrapper around one IPC call.
 */
const api = {} as Record<string, (...args: unknown[]) => Promise<unknown>>
for (const method of API_METHODS) {
  api[method] = (...args: unknown[]) => ipcRenderer.invoke(IPC_PREFIX + method, ...args)
}

const bridge = {
  api: api as unknown as AtharApi,
  onEvent(listener: (event: AtharEvent) => void): () => void {
    const wrapped = (_: unknown, event: AtharEvent): void => listener(event)
    ipcRenderer.on(EVENT_CHANNEL, wrapped)
    return () => ipcRenderer.removeListener(EVENT_CHANNEL, wrapped)
  },
  /** Resolve the real path of a file dropped onto the window. */
  pathForFile(file: File): string {
    return webUtils.getPathForFile(file)
  }
}

export type AtharBridge = typeof bridge

contextBridge.exposeInMainWorld('athar', bridge)
