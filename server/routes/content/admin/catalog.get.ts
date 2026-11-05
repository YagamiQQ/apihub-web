export default defineEventHandler(async (event) => {
  const auth = getRequestHeader(event, 'authorization') || ''
  if (!auth.toLowerCase().startsWith('bearer ')) {
    throw createError({ statusCode: 401, statusMessage: 'Missing Bearer token' })
  }
  const config = useRuntimeConfig()
  const gatewayBase = (config.gatewayBase as string) || 'http://localhost:8080'
  try {
    return await $fetch(`${gatewayBase}/api/v1/admin/catalog`, {
      headers: { Authorization: auth },
    })
  } catch (e: any) {
    const status = e?.statusCode ?? 500
    throw createError({ statusCode: status, statusMessage: e?.statusMessage || 'Gateway error' })
  }
})
