export default defineEventHandler(async (event) => {
  const auth = getRequestHeader(event, 'authorization') || ''
  if (!auth.toLowerCase().startsWith('bearer ')) {
    throw createError({ statusCode: 401, statusMessage: 'Missing Bearer token' })
  }
  const slug = getRouterParam(event, 'slug') || ''
  const body = await readBody<{ markdown: string }>(event)
  if (typeof body?.markdown !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'markdown (string) required' })
  }
  const config = useRuntimeConfig()
  const gatewayBase = (config.gatewayBase as string) || 'http://localhost:8080'
  try {
    await $fetch(`${gatewayBase}/api/v1/admin/catalog/docs/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: { markdown: body.markdown },
    })
    return { status: 'ok', slug }
  } catch (e: any) {
    const status = e?.statusCode ?? 500
    throw createError({ statusCode: status, statusMessage: e?.statusMessage || 'Gateway error' })
  }
})
