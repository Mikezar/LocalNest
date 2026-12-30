import type { EmbeddingModel, IndexSetup, DocumentIndexStatus } from '../api/types'

/**
 * The chunk sizes offered for a new index. Coarse steps on purpose: indexes are compared at
 * 128 vs 256 tokens, never 197 vs 198. All of them are within the backend's 64..max_tokens rule.
 */
export const CHUNK_SIZES = [64, 128, 256, 512] as const

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', ru: 'Russian', nl: 'Dutch' }

/** "English", "English, Dutch"; unknown codes are shown upper-cased. */
export function languagesLabel(codes: string[]): string {
  return codes.map((code) => LANGUAGE_NAMES[code] ?? code.toUpperCase()).join(', ')
}

/** The catalog entry for a model id, if the backend still lists it. */
export function findModel(models: EmbeddingModel[] | undefined, id: string) {
  return models?.find((model) => model.id === id) ?? null
}

/** A suggested name for a new index, e.g. "all-MiniLM-L6-v2 · 256". */
export function suggestedName(model: EmbeddingModel | null, chunkTokens: number): string {
  return model ? `${model.display_name} · ${chunkTokens}` : ''
}

/** The offered chunk sizes the model can take, smallest first. */
export function chunkSizesFor(model: EmbeddingModel | null): number[] {
  return model ? CHUNK_SIZES.filter((size) => size <= model.max_tokens) : []
}

export type IndexBuildState = 'empty' | 'building' | 'built' | 'partial'

/** Where an index's build stands, from its document counts. */
export function indexBuildState(index: IndexSetup): IndexBuildState {
  const done = index.documents_indexed + index.documents_failed
  if (index.documents_total === 0) return 'empty'
  if (done < index.documents_total) return 'building'
  return index.documents_failed > 0 ? 'partial' : 'built'
}

/** Indexes in the order the UI lists them: by name. */
export function sortIndexesByName(indexes: readonly DocumentIndexStatus[]): DocumentIndexStatus[] {
  return [...indexes].sort((a, b) => a.index_name.localeCompare(b.index_name))
}
