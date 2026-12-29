import { useQuery } from '@tanstack/react-query'

import { getDocuments } from '../api/client'
import { documentIndexing } from '../lib/documents'

export const DOCUMENTS_KEY = ['documents'] as const

/** How often the document list refreshes while files are still being indexed. */
export const DOCUMENTS_POLL_MS = 2000

/**
 * Every added document. Refreshes itself while files are being indexed, and is refreshed by
 * CorpusPage whenever a job finishes.
 */
export function useDocuments() {
  return useQuery({
    queryKey: DOCUMENTS_KEY,
    queryFn: getDocuments,
    refetchInterval: (query) =>
      query.state.data?.some((document) => {
        const state = documentIndexing(document)
        return state === 'indexing' || state === 'partial'
      })
        ? DOCUMENTS_POLL_MS
        : false,
  })
}
