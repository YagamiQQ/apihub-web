// composables/useDictionaries.ts
// Глобальный кэш справочников карточки: на сессию загружаются один раз.
import { ref } from 'vue'
import type { PartyDictionaries } from '~/utils/party-report'

export const PARTY_DICTIONARY_NAMES = [
  'okopf',
  'okfs',
  'bik',
  'okpo',
  'okato',
  'oktmo',
  'okogu',
] as const

export type PartyDictionaryName = (typeof PARTY_DICTIONARY_NAMES)[number]

let cachedDictionaries: PartyDictionaries | null = null
let pendingDictionaries: Promise<PartyDictionaries> | null = null

async function fetchDictionary(name: PartyDictionaryName): Promise<[string, Record<string, string>]> {
  try {
    const res = await fetch(`/api/v1/dictionaries/${name}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return [name, {}]
    const json: any = await res.json()
    const map: Record<string, string> = {}
    if (Array.isArray(json?.items)) {
      for (const item of json.items) {
        if (item && item.code !== undefined && item.label !== undefined) {
          map[String(item.code)] = String(item.label)
        }
      }
    }
    return [name, map]
  } catch {
    return [name, {}]
  }
}

async function loadAllDictionaries(): Promise<PartyDictionaries> {
  const entries = await Promise.all(PARTY_DICTIONARY_NAMES.map(fetchDictionary))
  const next: PartyDictionaries = {}
  for (const [name, map] of entries) next[name] = map
  cachedDictionaries = next
  return next
}

export function useDictionaries() {
  const dictionaries = ref<PartyDictionaries>(cachedDictionaries ?? {})
  const loading = ref<boolean>(!cachedDictionaries)

  async function loadDictionaries(): Promise<PartyDictionaries> {
    if (cachedDictionaries) {
      dictionaries.value = cachedDictionaries
      loading.value = false
      return cachedDictionaries
    }
    if (!pendingDictionaries) {
      pendingDictionaries = loadAllDictionaries().finally(() => {
        pendingDictionaries = null
      })
    }
    loading.value = true
    try {
      const result = await pendingDictionaries
      dictionaries.value = result
      return result
    } finally {
      loading.value = false
    }
  }

  return { dictionaries, loading, loadDictionaries }
}

/** Только для точечных тестов/верификации: сброс модульного кэша. */
export function resetDictionariesCache() {
  cachedDictionaries = null
  pendingDictionaries = null
}
