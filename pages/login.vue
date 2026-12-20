<script setup lang="ts">
useHead({ title: 'Вход — ApiHub' })

const route = useRoute()
const { openLogin } = useAuthModal()
const { isAuth, setReturnTo } = useAuth()

if (isAuth.value) {
  await navigateTo('/account')
} else {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
  if (redirect) setReturnTo(redirect)
  onMounted(() => openLogin())
}
</script>

<template>
  <section class="container py-16 max-w-md space-y-4">
    <h1 class="text-2xl font-semibold">Вход в аккаунт</h1>
    <p>Форма входа открывается в диалоге. Если окно закрылось, откройте его снова.</p>
    <button type="button" class="btn btn--primary" @click="openLogin()">Войти</button>
    <p><NuxtLink to="/" class="underline">Вернуться на главную</NuxtLink></p>
  </section>
</template>
