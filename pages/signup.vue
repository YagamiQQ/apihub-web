<script setup lang="ts">
useHead({ title: 'Регистрация — ApiHub' })

const route = useRoute()
const { openSignup } = useAuthModal()
const { isAuth, setReturnTo } = useAuth()

if (isAuth.value) {
  await navigateTo('/account')
} else {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
  if (redirect) setReturnTo(redirect)
  onMounted(() => openSignup())
}
</script>

<template>
  <section class="container py-16 max-w-md space-y-4">
    <h1 class="text-2xl font-semibold">Регистрация</h1>
    <p>Форма регистрации открывается в диалоге. Если окно закрылось, откройте его снова.</p>
    <button type="button" class="btn btn--primary" @click="openSignup()">Зарегистрироваться</button>
    <p><NuxtLink to="/" class="underline">Вернуться на главную</NuxtLink></p>
  </section>
</template>
