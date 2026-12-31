import { create } from 'zustand'

/** The parts of the window around the documents: whether the library panel is open, and what is typed in the search box. */
export const useShell = create<{ sidebarOpen: boolean; query: string }>(() => ({ sidebarOpen: true, query: '' }))

export const setSidebarOpen = (sidebarOpen: boolean): void => useShell.setState({ sidebarOpen })
export const toggleSidebar = (): void => useShell.setState((state) => ({ sidebarOpen: !state.sidebarOpen }))
export const setSearchQuery = (query: string): void => useShell.setState({ query })

/** Show the library itself (not search results, not hidden), for something that is about to be shown or named in it. */
export function showLibrary(): void {
  useShell.setState({ sidebarOpen: true, query: '' })
}
