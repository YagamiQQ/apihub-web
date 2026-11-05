// middleware/auth.ts — быстрая проверка наличия токена без сетевых вызовов.
// Данные юзера (/me) подтягивает сама страница в onMounted.
// Если токен окажется битым — useApi поймает 401 и сделает logout.
export default defineNuxtRouteMiddleware(() => {
  const { accessToken } = useAuth()
  if (!accessToken.value) {
    return navigateTo('/login')
  }
})
