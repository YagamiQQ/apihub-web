export default defineNuxtRouteMiddleware((to) => {
  const path = to.path.replace(/\/+$/, '').toLowerCase()
  if (path === '/docs/find-party' || path === '/products/find-party') {
    const { inn, ogrn } = to.query
    if (inn || ogrn) {
      return navigateTo({ path: '/products/party-check', query: { inn, ogrn } }, { replace: true, redirectCode: 302 })
    }
    return navigateTo('/faq', { replace: true, redirectCode: 302 })
  }
  if (path === '/docs' || path.startsWith('/docs/') || (path === '/design-system' && !import.meta.dev)) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  }
  if (['/products/auto', '/products/clean', '/products/email-company', '/products/suggestions'].includes(path)) {
    throw createError({ statusCode: 410, statusMessage: 'Gone' })
  }
})
