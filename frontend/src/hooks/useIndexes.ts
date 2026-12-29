import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { createIndex, deleteIndex, getIndexes, getModels } from '../api/client'
import type { CreateIndexRequest } from '../api/types'
import { indexBuildState } from '../lib/indexes'

/** How often the index list refreshes while an index is being built. */
export const INDEXES_POLL_MS = 2000

export const INDEXES_KEY = ['indexes'] as const
export const MODELS_KEY = ['models'] as const

/** All index setups, newest first. Refreshes itself while any index is being built. */
export function useIndexes() {
  return useQuery({
    queryKey: INDEXES_KEY,
    queryFn: getIndexes,
    refetchInterval: (query) =>
      query.state.data?.some((index) => indexBuildState(index) === 'building')
        ? INDEXES_POLL_MS
        : false,
  })
}

/** The models indexes can use. Refreshed by the hooks that change them or their index counts. */
export function useModels() {
  return useQuery({ queryKey: MODELS_KEY, queryFn: getModels, staleTime: Infinity })
}

export function useCreateIndex() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateIndexRequest) => createIndex(body),
    onSuccess: () => refreshIndexesAndModels(queryClient),
  })
}

export function useDeleteIndex() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteIndex(id),
    onSettled: () => refreshIndexesAndModels(queryClient),
  })
}

// Each model reports how many indexes use it, so index changes refresh the models too.
function refreshIndexesAndModels(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: INDEXES_KEY }),
    queryClient.invalidateQueries({ queryKey: MODELS_KEY }),
  ])
}
