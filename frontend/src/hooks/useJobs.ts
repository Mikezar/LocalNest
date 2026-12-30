import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { addToIndex, getJobs, syncCorpus } from '../api/client'
import { isActive } from '../lib/jobs'

/** Fast enough to feel live while something runs; no polling once everything is done. */
export const JOBS_POLL_MS = 1500

export const JOBS_KEY = ['jobs'] as const

/** All jobs, newest first. Refreshes itself while any job is queued or running. */
export function useJobs() {
  return useQuery({
    queryKey: JOBS_KEY,
    queryFn: getJobs,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? JOBS_POLL_MS : false),
  })
}

/** Queues a path for indexing, then refreshes the job list so the new job shows up. */
export function useAddToIndex() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (path: string) => addToIndex(path),
    onSettled: () => queryClient.invalidateQueries({ queryKey: JOBS_KEY }),
  })
}

/** Queues a sync of the corpus with disk, then refreshes the job list. */
export function useSyncCorpus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => syncCorpus(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: JOBS_KEY }),
  })
}
