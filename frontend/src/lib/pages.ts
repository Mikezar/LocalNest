/** The lab's pages, in workflow order. Compare and Evaluate are not built yet. */
export type Page = 'corpus' | 'indexes'

export const PAGE_KEY = 'localnest.page'

export const PAGE_TITLES: Record<Page, string> = {
  corpus: 'Corpus',
  indexes: 'Indexes',
}

export const isPage = (value: unknown): value is Page => value === 'corpus' || value === 'indexes'
