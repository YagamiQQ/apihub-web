// composables/useDictionaries.ts
// Глобальный кэш справочников карточки: на сессию загружаются один раз.
// SSR-safe: на сервере справочники тянутся напрямую с gatewayBase, а результат
// сериализуется в payload через useState, чтобы клиент не делал повторный запрос
// при гидрации.
import { ref } from 'vue'
import type { PartyDictionaries } from '~/utils/party-report'

export const PARTY_DICTIONARY_NAMES = [
  'okopf',
  'okfs',
  'bik',
  'okogu',
] as const

export type PartyDictionaryName = (typeof PARTY_DICTIONARY_NAMES)[number]

let cachedDictionaries: PartyDictionaries | null = null
let pendingDictionaries: Promise<PartyDictionaries> | null = null

function dictionaryUrl(name: PartyDictionaryName, serverBase: string): string {
  const path = `/api/v1/dictionaries/${name}`
  return serverBase ? `${serverBase}${path}` : path
}

async function fetchDictionary(
  name: PartyDictionaryName,
  serverBase: string,
): Promise<{ name: PartyDictionaryName; map: Record<string, string>; ok: boolean }> {
  try {
    const res = await fetch(dictionaryUrl(name, serverBase), {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return { name, map: {}, ok: false }
    const json: any = await res.json()
    const map: Record<string, string> = {}
    const items = json?.data?.items ?? json?.items
    if (json?.success !== false && Array.isArray(items)) {
      for (const item of items) {
        if (item?.code != null && item.label) {
          map[String(item.code)] = String(item.label)
        }
      }
    }
    return { name, map, ok: Object.keys(map).length > 0 }
  } catch {
    return { name, map: {}, ok: false }
  }
}

async function loadAllDictionaries(serverBase: string): Promise<{ dicts: PartyDictionaries; okCount: number }> {
  const entries = await Promise.all(
    PARTY_DICTIONARY_NAMES.map(name => fetchDictionary(name, serverBase)),
  )
  const next: PartyDictionaries = {}
  let okCount = 0
  for (const entry of entries) {
    next[entry.name] = entry.map
    if (entry.ok) okCount += 1
  }
  return { dicts: next, okCount }
}

function hasDictionaryData(value: PartyDictionaries | null | undefined): boolean {
  if (!value) return false
  return Object.values(value).some(map => map && Object.keys(map).length > 0)
}

export function useDictionaries() {
  const config = useRuntimeConfig()
  const serverBase = import.meta.server
    ? String(config.gatewayBase || '').replace(/\/$/, '')
    : ''

  // SSR-состояние сериализуется в payload и переиспользуется при гидрации.
  const dictionaries = useState<PartyDictionaries>(
    'party:dictionaries',
    () => (hasDictionaryData(cachedDictionaries) ? (cachedDictionaries as PartyDictionaries) : {}),
  )
  const loading = ref<boolean>(!hasDictionaryData(dictionaries.value))

  async function loadDictionaries(): Promise<PartyDictionaries> {
    if (hasDictionaryData(cachedDictionaries)) {
      dictionaries.value = cachedDictionaries as PartyDictionaries
      loading.value = false
      return cachedDictionaries as PartyDictionaries
    }
    if (hasDictionaryData(dictionaries.value)) {
      // пришли из SSR payload — не делаем повторный запрос
      cachedDictionaries = dictionaries.value
      loading.value = false
      return dictionaries.value
    }
    if (!pendingDictionaries) {
      loading.value = true
      pendingDictionaries = loadAllDictionaries(serverBase)
        .then(({ dicts, okCount }) => {
          // не кэшируем полностью пустой результат (например, gateway недоступен),
          // чтобы клиент мог повторить загрузку
          if (okCount > 0 || hasDictionaryData(dicts)) cachedDictionaries = dicts
          return dicts
        })
        .finally(() => {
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
