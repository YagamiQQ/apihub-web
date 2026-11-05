import type { H3Event } from 'h3'

/**
 * Проверяет, что запрос пришёл от админа:
 *  - в заголовке Authorization: Bearer <token>
 *  - gateway /api/v1/account/me отвечает `admin: true`.
 * Бросает 401/403 если нет.
 */
export async function requireAdmin(event: H3Event): Promise<void> {
  const auth = getRequestHeader(event, 'authorization') || ''
  if (!auth.toLowerCase().startsWith('bearer ')) {
    throw createError({ statusCode: 401, statusMessage: 'Missing Bearer token' })
  }
  const config = useRuntimeConfig()
  const gatewayBase = (config.gatewayBase as string) || 'http://localhost:8080'
  try {
    const me = await $fetch<{ admin?: boolean }>(`${gatewayBase}/api/v1/account/me`, {
      headers: { Authorization: auth },
    })
    if (!me?.admin) throw createError({ statusCode: 403, statusMessage: 'Admin only' })
  } catch (e: any) {
    const status = e?.statusCode ?? 401
    throw createError({ statusCode: status, statusMessage: e?.statusMessage || 'Auth failed' })
  }
}
