import { useQuery } from '@tanstack/react-query'

import { getDocumentIndexes } from '../api/client'

/** How often a file's index statuses refresh while one of them is still pending. */
export const DOCUMENT_INDEXES_POLL_MS = 2000

/** How an added file stands in each index. Refreshes itself while any index is still pending. */
export function useDocumentIndexes(documentId: string | null) {
  return useQuery({
    queryKey: ['documents', documentId, 'indexes'],
    queryFn: () => getDocumentIndexes(documentId!),
    enabled: documentId !== null,
    refetchInterval: (query) =>
      query.state.data?.some((entry) => entry.status === 'pending')
        ? DOCUMENT_INDEXES_POLL_MS
        : false,
  })
}
