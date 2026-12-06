import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { addModel, deleteModel, searchModels } from '../api/client'
import type { AddModelRequest } from '../api/types'
import { MODELS_KEY } from './useIndexes'

/** Hugging Face search; keeps the previous results on screen while the next ones load. */
export function useHubSearch(query: string, language: string) {
  return useQuery({
    queryKey: ['hub-search', query, language],
    queryFn: () => searchModels(query, language),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  })
}

export function useAddModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: AddModelRequest) => addModel(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MODELS_KEY })
      // Results mark models as already added.
      void queryClient.invalidateQueries({ queryKey: ['hub-search'] })
    },
  })
}

export function useDeleteModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteModel(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: MODELS_KEY }),
  })
}
