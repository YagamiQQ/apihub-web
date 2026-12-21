export default defineNuxtRouteMiddleware(async (to) => {
  const { accessToken, user, fetchMe, isAdmin } = useAuth()
  if (!accessToken.value) return navigateTo('/login')
  if (!user.value) await fetchMe()
  if (!isAdmin.value) {
    if (to.path === '/admin/corrections') {
      const base = import.meta.server ? useRuntimeConfig().gatewayBase : ''
      const me = await $fetch<{ permissions: string[] }>(`${base}/api/v1/operator/me`, {
        headers: { Authorization: `Bearer ${accessToken.value}` }, retry: 0, cache: 'no-store',
      }).catch(() => null)
      if (me?.permissions?.includes('corrections:manage')) return
    }
    throw createError({ statusCode: 403, statusMessage: 'Доступ только для администратора' })
  }
})
