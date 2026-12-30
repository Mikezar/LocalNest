import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addModel,
  addToIndex,
  ApiError,
  createIndex,
  deleteDocuments,
  deleteIndex,
  deleteModel,
  getDocuments,
  getDrives,
  getHealth,
  getIndexes,
  getJobs,
  getModels,
  listDirectory,
  scanDirectory,
  searchModels,
  syncCorpus,
  documentFileUrl,
  getDocumentBytes,
  getDocumentText,
} from './client'

const fetchMock = vi.fn()

function textResponse(status: number, text: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text) as unknown,
  } as Response
}

function jsonResponse(status: number, body: unknown) {
  return textResponse(status, JSON.stringify(body))
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockResolvedValue(jsonResponse(200, []))
})

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
})

describe('scanDirectory', () => {
  it('encodes the path as one URL segment', async () => {
    await scanDirectory('C:/a #b/c d')
    expect(fetchMock).toHaveBeenCalledWith('/api/directories/C%3A%2Fa%20%23b%2Fc%20d?depth=10')
  })
})

describe('getDrives', () => {
  it('lists drives from /drives', async () => {
    await getDrives()
    expect(fetchMock).toHaveBeenCalledWith('/api/drives')
  })
})

describe('listDirectory', () => {
  it('asks for one level only', async () => {
    await listDirectory('C:/x y')
    expect(fetchMock).toHaveBeenCalledWith('/api/directories/C%3A%2Fx%20y?depth=0')
  })
})

describe('addToIndex', () => {
  it('POSTs the path as one URL segment', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { job_id: 'abc', status: 'queued' }))
    await expect(addToIndex('C:/a #b/c.pdf')).resolves.toEqual({ job_id: 'abc', status: 'queued' })
    expect(fetchMock).toHaveBeenCalledWith('/api/directories/C%3A%2Fa%20%23b%2Fc.pdf', {
      method: 'POST',
    })
  })

  it('reports the backend detail when the path is rejected', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: "Path 'C:/gone' does not exist." }))
    await expect(addToIndex('C:/gone')).rejects.toMatchObject({
      status: 404,
      detail: "Path 'C:/gone' does not exist.",
    })
  })
})

describe('getJobs', () => {
  it('lists jobs from /jobs', async () => {
    await getJobs()
    expect(fetchMock).toHaveBeenCalledWith('/api/jobs')
  })
})

describe('getDocuments', () => {
  it('lists registered documents with a GET to /documents', async () => {
    await getDocuments()
    expect(fetchMock).toHaveBeenCalledWith('/api/documents')
  })
})

describe('syncCorpus', () => {
  it('POSTs to /documents/sync and returns the queued job', async () => {
    fetchMock.mockResolvedValue(jsonResponse(202, { job_id: 'sync-1', status: 'queued' }))
    await expect(syncCorpus()).resolves.toEqual({ job_id: 'sync-1', status: 'queued' })
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/sync', { method: 'POST' })
  })
})

describe('documentFileUrl', () => {
  it('points the browser at the served file', () => {
    expect(documentFileUrl('doc-1')).toBe('/api/documents/doc-1/file')
  })
})

describe('getDocumentText', () => {
  it('GETs the file and returns its text as written', async () => {
    fetchMock.mockResolvedValue(textResponse(200, 'alpha\n\nbeta'))
    await expect(getDocumentText('doc-1')).resolves.toBe('alpha\n\nbeta')
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/doc-1/file')
  })

  it('surfaces the backend detail when the file is gone', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: 'The file is not on disk' }))
    await expect(getDocumentText('doc-1')).rejects.toMatchObject({
      status: 404,
      message: 'The file is not on disk',
    })
  })
})

describe('getDocumentBytes', () => {
  it('GETs the file and returns its bytes', async () => {
    const bytes = new Uint8Array([80, 75]).buffer
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      arrayBuffer: async () => bytes,
    } as Response)
    await expect(getDocumentBytes('doc-1')).resolves.toBe(bytes)
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/doc-1/file')
  })
})

describe('deleteDocuments', () => {
  it('POSTs the ids to remove and accepts the empty 204 response', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 204,
      json: () => Promise.reject(new SyntaxError()),
    } as Response)
    await expect(deleteDocuments(['doc-1', 'doc-2'])).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith('/api/documents/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: ['doc-1', 'doc-2'] }),
    })
  })
})

describe('indexes', () => {
  it('lists models and indexes with GETs', async () => {
    await getModels()
    await getIndexes()
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/models')
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/indexes')
  })

  it('POSTs a new index as JSON', async () => {
    const body = { name: 'Small chunks', model_id: 'm', chunk_max_tokens: 128 }
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 'i', ...body }))
    await createIndex(body)
    expect(fetchMock).toHaveBeenCalledWith('/api/indexes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  })

  it('reports why a new index was rejected', async () => {
    fetchMock.mockResolvedValue(jsonResponse(409, { detail: 'Name already used' }))
    await expect(
      createIndex({ name: 'x', model_id: 'm', chunk_max_tokens: 128 }),
    ).rejects.toMatchObject({ status: 409, detail: 'Name already used' })
  })

  it('DELETEs an index and accepts the empty 204 response', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 204,
      json: () => Promise.reject(new SyntaxError()),
    } as Response)
    await expect(deleteIndex('index-1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith('/api/indexes/index-1', { method: 'DELETE' })
  })
})

describe('models', () => {
  it('searches with only the filters that are set', async () => {
    await searchModels('', '')
    await searchModels('e5 small', 'nl')
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/models/search')
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/models/search?q=e5+small&language=nl')
  })

  it('POSTs a model to add as JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, {}))
    await addModel({ name: 'intfloat/multilingual-e5-small' })
    expect(fetchMock).toHaveBeenCalledWith('/api/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'intfloat/multilingual-e5-small' }),
    })
  })

  it('DELETEs a model by id', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204 } as Response)
    await expect(deleteModel('m-1')).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith('/api/models/m-1', { method: 'DELETE' })
  })
})

describe('errors', () => {
  it('uses the detail from the response body', async () => {
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: 'Directory not found' }))
    const error = await scanDirectory('C:/nope').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 404, detail: 'Directory not found' })
  })

  it('falls back to a generic message when there is no detail', async () => {
    fetchMock.mockResolvedValue(jsonResponse(500, {}))
    await expect(getHealth()).rejects.toMatchObject({
      status: 500,
      detail: 'Request failed (500)',
    })
  })

  it('reports an unreachable backend when fetch itself fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(getHealth()).rejects.toMatchObject({ status: 0, detail: 'Backend unreachable' })
  })
})

describe('backend down behind the dev proxy', () => {
  it('treats an empty 500 from the proxy as an unreachable backend', async () => {
    fetchMock.mockResolvedValue(textResponse(500, ''))
    await expect(getHealth()).rejects.toMatchObject({ status: 500, detail: 'Backend unreachable' })
  })

  it.each([502, 503, 504])('treats %s as an unreachable backend', async (status) => {
    fetchMock.mockResolvedValue(textResponse(status, 'Bad Gateway'))
    await expect(getHealth()).rejects.toMatchObject({ detail: 'Backend unreachable' })
  })

  it('keeps a real server error distinct', async () => {
    fetchMock.mockResolvedValue(textResponse(500, 'Internal Server Error'))
    await expect(getHealth()).rejects.toMatchObject({ detail: 'Request failed (500)' })
  })
})
