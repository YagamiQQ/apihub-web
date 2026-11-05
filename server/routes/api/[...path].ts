import { proxyRequest } from 'h3'

/**
 * Catch-all proxy: все /api/** → gateway.
 *
 * Работает и в dev (gatewayBase=http://localhost:8080),
 * и в production Docker (gatewayBase=http://apihub-gateway:8080 — внутренняя сеть, <1ms).
 *
 * В production заменяет отсутствующий devProxy, у которого нет механизма для prod-режима.
 * Запросы идут через Nitro server (один hop), а не через Node.js HTTP proxy → Docker port.
 */
export default defineEventHandler((event) => {
  const config = useRuntimeConfig()
  const targetUrl = config.gatewayBase + event.path
  return proxyRequest(event, targetUrl)
})
