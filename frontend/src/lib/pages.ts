/** The lab's pages: the workflow (Compare and Evaluate are not built yet), then Models. */
export type Page = 'corpus' | 'indexes' | 'models'

export const PAGE_KEY = 'localnest.page'

export const PAGE_TITLES: Record<Page, string> = {
  corpus: 'Corpus',
  indexes: 'Indexes',
  models: 'Models',
}

export const isPage = (value: unknown): value is Page =>
  value === 'corpus' || value === 'indexes' || value === 'models'
