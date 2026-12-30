import { useQuery } from '@tanstack/react-query'

import { getDocumentText } from '../api/client'

/** The text of a plain-text or Markdown corpus file. Nothing is fetched unless `enabled`. */
export function useDocumentText(documentId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['documents', documentId, 'text'],
    queryFn: () => getDocumentText(documentId),
    enabled,
  })
}
