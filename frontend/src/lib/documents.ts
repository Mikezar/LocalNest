import type { DocumentStatus, IndexedDocument } from '../api/types'
import { normalize } from './jobs'

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  new: 'Added',
  indexed: 'Indexed',
  stale: 'Changed',
  failed: 'Failed',
  missing: 'Missing',
}

/** What each status means, shown next to the badge. */
export const DOCUMENT_STATUS_HINTS: Record<DocumentStatus, string> = {
  new: 'File details are saved for later indexing and sync',
  indexed: 'Content is indexed and can be searched',
  stale: 'The file changed on disk after its details were saved; it needs a sync',
  failed: 'Indexing this file failed',
  missing: 'The file is no longer at its saved location',
}

/** Registered documents keyed by normalized path, for quick lookups from the Browse tree. */
export type DocumentIndex = ReadonlyMap<string, IndexedDocument>

export function indexByPath(documents: readonly IndexedDocument[]): DocumentIndex {
  return new Map(documents.map((document) => [normalize(document.path_key), document]))
}

export function findDocument(index: DocumentIndex, path: string): IndexedDocument | null {
  return index.get(normalize(path)) ?? null
}

/** How many registered documents live in `folder` or below it. */
export function countInside(index: DocumentIndex, folder: string): number {
  const prefix = `${normalize(folder)}/`
  let count = 0
  for (const key of index.keys()) if (key.startsWith(prefix)) count++
  return count
}

/** The folder part of a display path: "C:\Docs\A\x.pdf" → "C:\Docs\A". */
export function locationOf(displayPath: string): string {
  const cut = Math.max(displayPath.lastIndexOf('\\'), displayPath.lastIndexOf('/'))
  return cut > 0 ? displayPath.slice(0, cut) : displayPath
}

/** How far an added file is indexed, across all indexes. */
export type DocumentIndexing = 'indexed' | 'partial' | 'indexing' | 'failed' | 'unindexed'

export function documentIndexing(document: IndexedDocument): DocumentIndexing {
  const { indexes_total: total, indexes_indexed: indexed, indexes_failed: failed } = document
  if (failed > 0) return 'failed'
  if (total === 0) return 'unindexed'
  if (indexed === total) return 'indexed'
  return indexed > 0 ? 'partial' : 'indexing'
}

export const DOCUMENT_INDEXING_LABELS: Record<DocumentIndexing, string> = {
  indexed: 'Indexed',
  partial: 'Partly indexed',
  indexing: 'Indexing',
  failed: 'Failed',
  unindexed: 'Not indexed',
}

/** What the file's indexing state means, with its counts. */
export function documentIndexingHint(document: IndexedDocument): string {
  const { indexes_total: total, indexes_indexed: indexed, indexes_failed: failed } = document
  const of = `${indexed} of ${total} ${total === 1 ? 'index' : 'indexes'}`
  switch (documentIndexing(document)) {
    case 'indexed':
      return total === 1 ? 'Indexed in the only index' : `Indexed in all ${total} indexes`
    case 'partial':
      return `Indexed in ${of}; the rest are still indexing`
    case 'indexing':
      return 'Waiting to be indexed'
    case 'failed':
      return `Indexing failed in ${failed} of ${total} ${total === 1 ? 'index' : 'indexes'}`
    case 'unindexed':
      return 'There are no indexes yet'
  }
}

/** A problem with the file on disk, if any: changed since it was added, or gone. */
export function diskIssue(document: IndexedDocument): 'stale' | 'missing' | null {
  return document.status === 'stale' || document.status === 'missing' ? document.status : null
}
