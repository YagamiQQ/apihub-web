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
  // Browser calls this route same-origin; gateway CORS allowlist is for direct
  // calls and must not reject server-side proxy POST/PATCH requests from a
  // local/staging web origin (e.g. 127.0.0.1:3100 vs SITE_URL).
  delete event.node.req.headers.origin
  delete event.node.req.headers.referer
  const targetUrl = config.gatewayBase + event.path
  return proxyRequest(event, targetUrl)
})
