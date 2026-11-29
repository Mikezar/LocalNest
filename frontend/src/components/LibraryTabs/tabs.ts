export type LibraryTab = 'browse' | 'documents' | 'jobs'

/** Ids linking each tab to its panel (aria-controls / aria-labelledby). */
export const tabId = (tab: LibraryTab) => `library-tab-${tab}`
export const panelId = (tab: LibraryTab) => `library-panel-${tab}`
