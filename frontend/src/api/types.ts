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

export type JobKind = 'scan' | 'index'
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
}

/** POST /directories/{path} (202). */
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
