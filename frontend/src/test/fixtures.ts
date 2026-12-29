import type {
  DocumentIndexStatus,
  EmbeddingModel,
  FileSystemNode,
  HubModel,
  IndexedDocument,
  IndexSetup,
  Job,
} from '../api/types'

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

export function aDocumentIndex(overrides: Partial<DocumentIndexStatus> = {}): DocumentIndexStatus {
  return {
    document_id: 'doc-1',
    index_id: 'index-1',
    index_name: 'MiniLM · 256',
    status: 'indexed',
    error: null,
    chunk_count: 12,
    indexed_at: '2026-12-29T10:02:11+00:00',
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
    indexes_total: 0,
    indexes_indexed: 0,
    indexes_failed: 0,
    ...overrides,
  }
}

export const miniLm: EmbeddingModel = {
  id: 'c8a592b8-72c3-42a2-9a8f-03b80228398a',
  name: 'sentence-transformers/all-MiniLM-L6-v2',
  display_name: 'all-MiniLM-L6-v2',
  dimensions: 384,
  max_tokens: 256,
  languages: ['en'],
  license: 'apache-2.0',
  size_bytes: 90_868_376,
  revision: '1110a243fdf4706b3f48f1d95db1a4f5529b4d41',
  query_prefix: null,
  document_prefix: null,
  is_builtin: true,
  index_count: 0,
  added_at: '2026-12-05T18:00:00+00:00',
}

export const e5Small: EmbeddingModel = {
  id: '5f0c1d2e-0000-4000-8000-000000000002',
  name: 'intfloat/multilingual-e5-small',
  display_name: 'multilingual-e5-small',
  dimensions: 384,
  max_tokens: 512,
  languages: ['en', 'nl', 'ru'],
  license: 'mit',
  size_bytes: 470_641_600,
  revision: '614241f6b3a0c9f3e5d8a7b6c5d4e3f2a1b0c9d8',
  query_prefix: 'query: ',
  document_prefix: 'passage: ',
  is_builtin: false,
  index_count: 0,
  added_at: '2026-12-06T10:00:00+00:00',
}

export function aHubModel(overrides: Partial<HubModel> = {}): HubModel {
  return {
    name: 'intfloat/multilingual-e5-small',
    display_name: 'multilingual-e5-small',
    downloads: 1_234_567,
    likes: 300,
    license: 'mit',
    languages: ['en', 'nl', 'ru'],
    size_bytes: 470_619_136,
    parameters: 117_654_272,
    already_added: false,
    ...overrides,
  }
}

export function anIndex(overrides: Partial<IndexSetup> = {}): IndexSetup {
  return {
    id: 'index-1',
    name: 'MiniLM · 256',
    model_id: miniLm.id,
    embedding_model: miniLm.name,
    chunk_max_tokens: 256,
    dimension: 384,
    created_at: '2026-12-02T19:08:42+00:00',
    documents_total: 3,
    documents_indexed: 3,
    documents_failed: 0,
    ...overrides,
  }
}
