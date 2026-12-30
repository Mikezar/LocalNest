export type NodeKind = 'file' | 'folder' | 'drive'

export interface HealthResponse {
  status: 'healthy'
  application: string
  version: string
  environment: string
}

export interface FileSystemNode {
  path: string
  name: string
  kind: NodeKind
  modified_at: string
  extension?: string | null
  size_bytes?: number | null
  children?: FileSystemNode[] | null
}

export type JobKind = 'scan' | 'index' | 'sync'
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed'

/** GET /jobs and GET /jobs/{id}. Times are ISO strings in UTC. */
export interface Job {
  id: string
  kind: JobKind
  status: JobStatus
  /** Kind-specific; scan jobs carry `{ path }`. */
  payload: Record<string, unknown>
  created_at: string
  started_at: string | null
  finished_at: string | null
  error: string | null
}

/** Matches the backend's DocumentStatus. */
export type DocumentStatus = 'new' | 'indexed' | 'stale' | 'failed' | 'missing'

/** GET /documents: an added file, whether or not it is indexed yet. */
export interface IndexedDocument {
  id: string
  name: string
  path_key: string
  display_path: string
  status: DocumentStatus
  extension: string | null
  size_bytes: number
  created_at: string
  modified_at_disk: string
  /** How many indexes exist, and in how many of them this file is indexed or failed. */
  indexes_total: number
  indexes_indexed: number
  indexes_failed: number
}

/** POST /directories/{path} and POST /documents/sync (202): the job that was queued. */
export interface AddToIndexResponse {
  job_id: string
  status: JobStatus
}

export interface BrowseEntry {
  name: string
  path: string
  /** Optional on the wire; the picker treats a missing kind as a folder. */
  kind?: Extract<NodeKind, 'drive' | 'folder'>
}

export interface BrowseResponse {
  path: string | null
  parent: string | null
  entries: BrowseEntry[]
}

/** GET /models: an embedding model an index can use. */
export interface EmbeddingModel {
  id: string
  name: string
  display_name: string
  dimensions: number
  max_tokens: number
  languages: string[]
  license: string
  size_bytes: number
  revision: string
  query_prefix: string | null
  document_prefix: string | null
  is_builtin: boolean
  index_count: number
  added_at: string
}

/** GET /models/search: a Hugging Face model that passed the search filters. */
export interface HubModel {
  name: string
  display_name: string
  downloads: number
  likes: number
  license: string
  languages: string[]
  /** Weight size estimated from the parameter count per data type; 0 when unknown. */
  size_bytes: number
  parameters: number | null
  already_added: boolean
}

export interface AddModelRequest {
  name: string
  query_prefix?: string
  document_prefix?: string
}

/** One chunk of an indexed document: a piece of its text, with the headings above it. */
export interface DocumentChunk {
  chunk_id: string
  ordinal: number
  headings: string[]
  text: string
}

export type IndexDocumentStatus = 'pending' | 'indexed' | 'failed'

/** How one added file stands in one index. */
export interface DocumentIndexStatus {
  document_id: string
  index_id: string
  index_name: string
  status: IndexDocumentStatus
  error: string | null
  chunk_count: number | null
  indexed_at: string | null
}

export interface IndexSetup {
  id: string
  name: string
  model_id: string
  embedding_model: string
  chunk_max_tokens: number
  dimension: number
  created_at: string
  /** Build progress over the corpus: pending files are total - indexed - failed. */
  documents_total: number
  documents_indexed: number
  documents_failed: number
}

export interface CreateIndexRequest {
  name: string
  model_id: string
  chunk_max_tokens: number
}
