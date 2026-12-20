import { requireAdmin } from '../../../utils/admin'

export default defineEventHandler(async event => {
  const { gatewayBase } = useRuntimeConfig()
  const url = `${gatewayBase}/api/monitoring/health`
  setHeader(event, 'Cache-Control', 'private, no-store')
  if (getRequestHeader(event, 'authorization')) {
    await requireAdmin(event)
    return proxyRequest(event, url)
  }
  try {
    const health = await $fetch<{
      overallStatus: string
      servicesTotal: number
      services: Record<string, { lastChecked?: string }>
    }>(url, { retry: 0, timeout: 5000 })
    const times = Object.values(health.services).map(s => Date.parse(s.lastChecked || '')).filter(Number.isFinite)
    if (health.servicesTotal > 0 && times.length && ['UP', 'DOWN', 'DEGRADED'].includes(health.overallStatus)) {
      return { status: health.overallStatus, checked: new Date(Math.max(...times)).toISOString() }
    }
  } catch {
    // Недоступность диагностики не означает отказ всех сервисов.
  }
  return { status: null, checked: null }
})
