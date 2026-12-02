import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { createIndex, deleteIndex, getIndexes, getModels } from '../api/client'
import type { CreateIndexRequest } from '../api/types'

export const INDEXES_KEY = ['indexes'] as const
export const MODELS_KEY = ['models'] as const

/** All index setups, newest first. */
export function useIndexes() {
  return useQuery({ queryKey: INDEXES_KEY, queryFn: getIndexes })
}

/** The supported embedding models. The catalog only changes with a backend release. */
export function useModels() {
  return useQuery({ queryKey: MODELS_KEY, queryFn: getModels, staleTime: Infinity })
}

export function useCreateIndex() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateIndexRequest) => createIndex(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INDEXES_KEY }),
  })
}

export function useDeleteIndex() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteIndex(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: INDEXES_KEY }),
  })
}
