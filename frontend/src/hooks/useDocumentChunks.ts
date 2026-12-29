import { useQuery } from '@tanstack/react-query'

import { getDocumentChunks } from '../api/client'

/** The chunks of a document in one index. Nothing is fetched until an index is chosen. */
export function useDocumentChunks(indexId: string | null, documentId: string) {
  return useQuery({
    queryKey: ['documents', documentId, 'chunks', indexId],
    queryFn: () => getDocumentChunks(indexId!, documentId),
    enabled: indexId !== null,
  })
}
