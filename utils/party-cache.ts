/**
 * Небольшой in-memory кэш ответа карточки контрагента (SSR + клиент).
 *
 * Ключ кэша формируется страницей и включает идентификатор, режим demo,
 * версию правил и отпечаток токена/entitlements: анонимный (free) ответ
 * никогда не переиспользуется для авторизованного PRO-запроса и наоборот.
 * Хранилище живёт в памяти процесса (на сервере — Nitro, на клиенте —
 * модульный singleton вкладки), записи ограничены TTL и размером.
 */

export interface PartyCacheEntry<T> {
  value: T
  expiresAt: number
}

const MAX_CACHE_ENTRIES = 200
const cache = new Map<string, PartyCacheEntry<unknown>>()

/** FNV-1a (два прохода с разными seed) — короткий стабильный отпечаток токена. */
export function hashPartyToken(token: string | null | undefined): string {
  const value = String(token || '')
  if (!value) return 'anon'
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= code + i
    h2 = Math.imul(h2, 0x01000193) >>> 0
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

export function partyCacheKey(parts: {
  identifier: string
  demo?: boolean
  rulesVersion?: string
  authFingerprint?: string
}): string {
  const rules = String(parts.rulesVersion || 'current')
  const auth = parts.authFingerprint || 'anon'
  return `party-card:v1:${parts.identifier}|demo:${parts.demo ? '1' : '0'}|rules:${rules}|auth:${auth}`
}

export function readPartyCache<T>(key: string, now = Date.now()): T | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    cache.delete(key)
    return null
  }
  return entry.value as T
}

export function writePartyCache<T>(key: string, value: T, ttlSeconds: number, now = Date.now()): void {
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) return
  if (cache.has(key)) cache.delete(key)
  cache.set(key, { value, expiresAt: now + ttlSeconds * 1000 })
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

export function clearPartyCache(): void {
  cache.clear()
}
