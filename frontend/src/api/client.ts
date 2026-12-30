import type {
  AddModelRequest,
  AddToIndexResponse,
  CreateIndexRequest,
  DocumentChunk,
  DocumentIndexStatus,
  EmbeddingModel,
  FileSystemNode,
  HealthResponse,
  HubModel,
  IndexedDocument,
  IndexSetup,
  Job,
} from './types'

const API_BASE = '/api'

/**
 * `depth` on GET /directories (backend allows 0–10): 0 = the folder's own items only,
 * N = N more levels below them.
 */
const SCAN_DEPTH = 10
const PICKER_DEPTH = 0

export class ApiError extends Error {
  readonly status: number
  readonly detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = init ? await fetch(url, init) : await fetch(url)
  } catch {
    throw new ApiError(0, 'Backend unreachable')
  }

  if (!response.ok) {
    throw new ApiError(response.status, await errorDetail(response))
  }

  // 204 No Content (e.g. DELETE) has no body to parse.
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

// The Vite dev proxy answers an empty 500 (or a gateway error) when FastAPI is not running.
const GATEWAY_ERRORS = new Set([502, 503, 504])

async function errorDetail(response: Response): Promise<string> {
  const text = await response.text().catch(() => '')

  if (GATEWAY_ERRORS.has(response.status) || (response.status === 500 && text === '')) {
    return 'Backend unreachable'
  }

  try {
    const body: unknown = JSON.parse(text)
    if (body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string') {
      return body.detail
    }
  } catch {
    // Not JSON, e.g. FastAPI's plain-text "Internal Server Error".
  }
  return `Request failed (${response.status})`
}

export function getHealth(): Promise<HealthResponse> {
  return request(`${API_BASE}/health`)
}

export function getDrives(): Promise<FileSystemNode[]> {
  return request(`${API_BASE}/drives`)
}

export function scanDirectory(path: string): Promise<FileSystemNode[]> {
  return request(`${API_BASE}/directories/${encodeURIComponent(path)}?depth=${SCAN_DEPTH}`)
}

/** One level under `path`, for the folder picker (which keeps only the folders). */
export function listDirectory(path: string): Promise<FileSystemNode[]> {
  return request(`${API_BASE}/directories/${encodeURIComponent(path)}?depth=${PICKER_DEPTH}`)
}

/** Queues a job that registers the file, or every supported file under the folder. */
export function addToIndex(path: string): Promise<AddToIndexResponse> {
  return request(`${API_BASE}/directories/${encodeURIComponent(path)}`, { method: 'POST' })
}

/** All jobs, newest first. */
export function getJobs(): Promise<Job[]> {
  return request(`${API_BASE}/jobs`)
}

/** Every added file, whatever its status. */
export function getDocuments(): Promise<IndexedDocument[]> {
  return request(`${API_BASE}/documents`)
}

/** Queues a job that checks every added file for changes on disk. Reuses a queued one. */
export function syncCorpus(): Promise<AddToIndexResponse> {
  return request(`${API_BASE}/documents/sync`, { method: 'POST' })
}

/** Removes files from the corpus: their rows, chunks and vectors. The files on disk stay. */
export function deleteDocuments(ids: string[]): Promise<void> {
  return request(`${API_BASE}/documents/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  })
}

/** How an added file stands in each index: indexed, pending or failed. */
export function getDocumentIndexes(documentId: string): Promise<DocumentIndexStatus[]> {
  return request(`${API_BASE}/documents/${documentId}/indexes`)
}

/** The chunks of a document in one index, in document order. */
export function getDocumentChunks(indexId: string, documentId: string): Promise<DocumentChunk[]> {
  return request(`${API_BASE}/indexes/${indexId}/documents/${documentId}/chunks`)
}

/** Where the browser can load a corpus file itself, e.g. as the source of a PDF frame. */
export function documentFileUrl(documentId: string): string {
  return `${API_BASE}/documents/${documentId}/file`
}

async function fetchDocumentFile(documentId: string): Promise<Response> {
  let response: Response
  try {
    response = await fetch(documentFileUrl(documentId))
  } catch {
    throw new ApiError(0, 'Backend unreachable')
  }
  if (!response.ok) {
    throw new ApiError(response.status, await errorDetail(response))
  }
  return response
}

/** The text of a plain-text or Markdown corpus file, as written. */
export async function getDocumentText(documentId: string): Promise<string> {
  return (await fetchDocumentFile(documentId)).text()
}

/** The bytes of a corpus file, for rendering in the browser (Word files). */
export async function getDocumentBytes(documentId: string): Promise<ArrayBuffer> {
  return (await fetchDocumentFile(documentId)).arrayBuffer()
}

/** The embedding models the backend supports; new indexes must use one of these. */
export function getModels(): Promise<EmbeddingModel[]> {
  return request(`${API_BASE}/models`)
}

/** All index setups, newest first. */
export function getIndexes(): Promise<IndexSetup[]> {
  return request(`${API_BASE}/indexes`)
}

export function createIndex(body: CreateIndexRequest): Promise<IndexSetup> {
  return request(`${API_BASE}/indexes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function deleteIndex(id: string): Promise<void> {
  return request(`${API_BASE}/indexes/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** Suitable embedding models on Hugging Face, most downloaded first; both filters are optional. */
export function searchModels(query: string, language: string): Promise<HubModel[]> {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (language) params.set('language', language)
  const search = params.toString()
  return request(`${API_BASE}/models/search${search ? `?${search}` : ''}`)
}

export function addModel(body: AddModelRequest): Promise<EmbeddingModel> {
  return request(`${API_BASE}/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function deleteModel(id: string): Promise<void> {
  return request(`${API_BASE}/models/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
