import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { encodePartyEnvelope } from '../../../utils/party-envelope'

/**
 * BFF карточки компании для браузера/SSR.
 *
 * Сервер сам ходит в gateway (или читает demo-фикстуру), проверяет ответ и
 * упаковывает DTO в opaque-конверт. В Network и `__NUXT_DATA__` клиент видит
 * только строку конверта, а не структурированный объект компании. Ошибки
 * отдаются минимальным JSON без данных компании.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const query = getQuery(event)
  const demo = String(query.demo || '') === '1'
  const inn = String(query.inn || '').trim()
  const ogrn = String(query.ogrn || '').trim()
  const identifier = String(query.id || '').trim() || inn || ogrn

  if (!identifier) {
    setResponseStatus(event, 400)
    return { ok: false, status: 400, message: 'Не указан идентификатор компании' }
  }

  let status = 200
  let json: any = null

  if (demo) {
    const candidates = [join(process.cwd(), 'public'), join(process.cwd(), '.output', 'public')]
    for (const base of candidates) {
      try {
        json = JSON.parse(await readFile(join(base, 'demo', 'party', `${identifier}.json`), 'utf8'))
        break
      } catch {
        // пробуем следующий каталог / обычный API
      }
    }
  }

  if (!json) {
    const params = new URLSearchParams()
    if (inn) params.set('inn', inn)
    if (ogrn) params.set('ogrn', ogrn)
    if (!inn && !ogrn) params.set('inn', identifier)

    const headers: Record<string, string> = { Accept: 'application/json' }
    const authHeader = getRequestHeader(event, 'authorization')
    if (authHeader) {
      headers.Authorization = authHeader
    } else {
      const cookies = parseCookies(event)
      if (cookies.accessToken) {
        try {
          headers.Authorization = `Bearer ${decodeURIComponent(cookies.accessToken)}`
        } catch {
          headers.Authorization = `Bearer ${cookies.accessToken}`
        }
      }
    }

    try {
      const gatewayBase = String(config.gatewayBase || '').replace(/\/$/, '')
      const response = await fetch(`${gatewayBase}/api/v1/party/check?${params.toString()}`, {
        headers,
      })
      status = response.status
      try {
        json = await response.json()
      } catch {
        json = null
      }
    } catch {
      setResponseStatus(event, 502)
      return { ok: false, status: 502, message: 'Сервис проверки временно недоступен' }
    }
  }

  if (!json || json.success !== true || !json.data || !json.data.identity
      || (!json.data.inn && !json.data.ogrn) || status >= 400) {
    const apiMessage = typeof json?.error?.message === 'string' ? json.error.message : ''
    const finalStatus = status >= 400 ? status : 502
    setResponseStatus(event, finalStatus)
    return { ok: false, status: finalStatus, message: apiMessage }
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')
  return {
    ok: true,
    status: 200,
    env: encodePartyEnvelope(json.data),
  }
})
