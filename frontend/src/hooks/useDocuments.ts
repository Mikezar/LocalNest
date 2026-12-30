import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { deleteDocuments, getDocuments } from '../api/client'
import { documentIndexing } from '../lib/documents'
import { INDEXES_KEY } from './useIndexes'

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

/** Removes documents from the corpus and refreshes everything that counted them. */
export function useDeleteDocuments() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => deleteDocuments(ids),
    onSuccess: (_, ids) => {
      // The removed files' own queries (indexes, chunks) must not refetch into 404s.
      for (const id of ids) queryClient.removeQueries({ queryKey: ['documents', id] })
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: DOCUMENTS_KEY }),
        // Each index reports how many documents it has.
        queryClient.invalidateQueries({ queryKey: INDEXES_KEY }),
      ]),
  })
}
