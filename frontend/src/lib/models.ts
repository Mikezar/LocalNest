import { languagesLabel } from './indexes'

/** Languages offered as a search filter: the ones LocalNest's users write in, plus common ones. */
export const SEARCH_LANGUAGES: { code: string; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ru', label: 'Russian' },
  { code: 'nl', label: 'Dutch' },
  { code: 'de', label: 'German' },
  { code: 'fr', label: 'French' },
  { code: 'es', label: 'Spanish' },
]

/** "English", or "Multilingual (94 languages)" for models that list many. */
export function modelLanguages(codes: string[]): string {
  const languages = codes.filter((code) => code !== 'multilingual')
  if (languages.length === 0) return codes.includes('multilingual') ? 'Multilingual' : 'Unknown'
  if (languages.length > 4 || codes.includes('multilingual')) {
    return `Multilingual (${languages.length} ${languages.length === 1 ? 'language' : 'languages'})`
  }
  return languagesLabel(languages)
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

/** 1234567 -> "1.2M" */
export function formatCount(value: number): string {
  return compact.format(value)
}

/** 117654272 -> "118M", 1_500_000_000 -> "1.5B"; null when Hugging Face doesn't say. */
export function formatParameters(parameters: number | null): string | null {
  return parameters === null ? null : compact.format(parameters)
}

const LICENSE_NAMES: Record<string, string> = {
  'apache-2.0': 'Apache 2.0',
  mit: 'MIT',
  'bsd-3-clause': 'BSD 3-Clause',
  'cc-by-4.0': 'CC BY 4.0',
}

/** "apache-2.0" -> "Apache 2.0"; unknown ids are shown as they are. */
export function formatLicense(id: string): string {
  return LICENSE_NAMES[id] ?? id
}
