import { useQuery } from '@tanstack/react-query'

import { getDocumentBytes } from '../api/client'
import { docxToHtml } from '../lib/docx'

/** A Word corpus file rendered to HTML in the browser. Nothing is fetched unless `enabled`. */
export function useDocumentHtml(documentId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['documents', documentId, 'html'],
    queryFn: async () => docxToHtml(await getDocumentBytes(documentId)),
    enabled,
  })
}
