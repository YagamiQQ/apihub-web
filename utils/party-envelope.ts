/**
 * Opaque-конверт для ответа карточки компании.
 *
 * Сервер упаковывает уже нормализованный/сжатый DTO в нечитаемую строку,
 * чтобы в Network/`__NUXT_DATA__` не лежал структурированный JSON-объект
 * компании (как HTML-ответ карточки Rusprofile). Это именно маскирование
 * выходного формата, а не криптографическая защита: реальные платные данные
 * на клиент не попадают на серверном слое (locked/masked DTO).
 */

const PREFIX = 'v1.'
const SALT = 'apihub-party-card-envelope-2026'
const NONCE_LEN = 8

function randomNonce(): Uint8Array {
  const out = new Uint8Array(NONCE_LEN)
  const c = (globalThis as any).crypto
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(out)
  } else {
    for (let i = 0; i < out.length; i += 1) out[i] = Math.floor(Math.random() * 256)
  }
  return out
}

function keyByte(nonce: Uint8Array, index: number): number {
  let k = Math.imul(index + 1, 0x9e3779b1)
  k ^= nonce[index % nonce.length] << ((index % 4) * 8)
  k ^= SALT.charCodeAt(index % SALT.length)
  k ^= index * 131
  return (k ^ (k >>> 16) ^ (k >>> 8)) & 0xff
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  const b64 = btoa(binary)
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(token: string): Uint8Array | null {
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const binary = atob(padded)
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

export function encodePartyEnvelope(value: unknown): string {
  const json = JSON.stringify(value)
  const data = new TextEncoder().encode(json)
  const nonce = randomNonce()
  const out = new Uint8Array(NONCE_LEN + data.length)
  out.set(nonce, 0)
  for (let i = 0; i < data.length; i += 1) {
    out[NONCE_LEN + i] = data[i] ^ keyByte(nonce, i)
  }
  return PREFIX + bytesToBase64Url(out)
}

export function decodePartyEnvelope<T = unknown>(token: unknown): T | null {
  if (typeof token !== 'string' || !token.startsWith(PREFIX)) return null
  const bytes = base64UrlToBytes(token.slice(PREFIX.length))
  if (!bytes || bytes.length <= NONCE_LEN) return null
  const nonce = bytes.subarray(0, NONCE_LEN)
  const data = new Uint8Array(bytes.length - NONCE_LEN)
  for (let i = 0; i < data.length; i += 1) {
    data[i] = bytes[NONCE_LEN + i] ^ keyByte(nonce, i)
  }
  try {
    return JSON.parse(new TextDecoder().decode(data)) as T
  } catch {
    return null
  }
}
