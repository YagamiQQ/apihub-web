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
    const response = await $fetch.raw<{
      overallStatus: string
      servicesTotal: number
      error?: string
      services: Record<string, { lastChecked?: string }>
    }>(url, { retry: 0, timeout: 5000, ignoreResponseError: true })
    const health = response._data
    if (!health || ![200, 503].includes(response.status)) throw new Error('No monitoring data')
    if (health.error === 'worker_unreachable') {
      return { status: null, checked: null, monitoringUnavailable: true, updated: new Date().toISOString() }
    }
    const times = Object.values(health.services).map(s => Date.parse(s.lastChecked || '')).filter(Number.isFinite)
    if (health.servicesTotal > 0 && times.length && ['UP', 'DOWN', 'DEGRADED'].includes(health.overallStatus)) {
      return { status: health.overallStatus, checked: new Date(Math.max(...times)).toISOString(), updated: new Date().toISOString() }
    }
  } catch {
    // Недоступность диагностики не означает отказ всех сервисов.
  }
  return { status: null, checked: null, updated: new Date().toISOString() }
})
