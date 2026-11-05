export default defineNuxtRouteMiddleware(async () => {
  const { accessToken, user, fetchMe, isAdmin } = useAuth()
  if (!accessToken.value) return navigateTo('/login')
  if (!user.value) await fetchMe()
  if (!isAdmin.value) {
    throw createError({ statusCode: 403, statusMessage: 'Доступ только для администратора' })
  }
})
