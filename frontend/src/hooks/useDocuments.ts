import { useQuery } from '@tanstack/react-query'

import { getDocuments } from '../api/client'

export const DOCUMENTS_KEY = ['documents'] as const

/** Every registered document. Refreshed by LibraryPage whenever a job finishes. */
export function useDocuments() {
  return useQuery({ queryKey: DOCUMENTS_KEY, queryFn: getDocuments })
}
