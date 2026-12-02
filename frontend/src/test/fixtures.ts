import type { EmbeddingModel, FileSystemNode, IndexedDocument, IndexSetup, Job } from '../api/types'

const t = '2026-11-25T09:14:00Z'

export const aPdf: FileSystemNode = {
  path: 'C:/Docs/Knowledge/Arch/a.pdf',
  name: 'a.pdf',
  kind: 'file',
  modified_at: t,
  extension: '.pdf',
  size_bytes: 2_400_000,
}

export const sMd: FileSystemNode = {
  path: 'C:/Docs/Knowledge/Arch/Dist/s.md',
  name: 's.md',
  kind: 'file',
  modified_at: t,
  extension: '.md',
  size_bytes: 12_288,
}

export const dist: FileSystemNode = {
  path: 'C:/Docs/Knowledge/Arch/Dist',
  name: 'Dist',
  kind: 'folder',
  modified_at: t,
  children: [sMd],
}

export const arch: FileSystemNode = {
  path: 'C:/Docs/Knowledge/Arch',
  name: 'Arch',
  kind: 'folder',
  modified_at: t,
  children: [aPdf, dist],
}

export const empty: FileSystemNode = {
  path: 'C:/Docs/Knowledge/Empty',
  name: 'Empty',
  kind: 'folder',
  modified_at: t,
  children: [],
}

/** Shaped like today's backend: no extension, no size. */
export const notes: FileSystemNode = {
  path: 'C:/Docs/Knowledge/notes.txt',
  name: 'notes.txt',
  kind: 'file',
  modified_at: t,
}

export const scanResult: FileSystemNode[] = [arch, empty, notes]
export const rootPath = 'C:/Docs/Knowledge'

export function aJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'job-1',
    kind: 'scan',
    status: 'completed',
    payload: { path: 'C:\\Docs\\Knowledge\\Arch' },
    created_at: '2026-11-29T10:00:00+00:00',
    started_at: '2026-11-29T10:00:01+00:00',
    finished_at: '2026-11-29T10:00:04+00:00',
    error: null,
    ...overrides,
  }
}

export function aDocument(overrides: Partial<IndexedDocument> = {}): IndexedDocument {
  return {
    id: 'doc-1',
    name: 'a.pdf',
    path_key: 'c:/docs/knowledge/arch/a.pdf',
    display_path: 'C:\\Docs\\Knowledge\\Arch\\a.pdf',
    status: 'new',
    extension: '.pdf',
    size_bytes: 2_400_000,
    created_at: '2026-11-29T10:00:04+00:00',
    modified_at_disk: '2026-11-25T09:14:00+00:00',
    ...overrides,
  }
}

export const miniLm: EmbeddingModel = {
  id: 'sentence-transformers/all-MiniLM-L6-v2',
  display_name: 'all-MiniLM-L6-v2',
  dimensions: 384,
  max_tokens: 256,
  languages: ['en'],
}

export function anIndex(overrides: Partial<IndexSetup> = {}): IndexSetup {
  return {
    id: 'index-1',
    name: 'MiniLM · 256',
    embedding_model: miniLm.id,
    chunk_max_tokens: 256,
    dimension: 384,
    created_at: '2026-12-02T19:08:42+00:00',
    ...overrides,
  }
}
