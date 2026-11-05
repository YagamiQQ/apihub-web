<script setup lang="ts">
useHead({ title: 'Регистрация — API Hub' })

const { openSignup } = useAuthModal()
const { isAuth } = useAuth()

// Если уже авторизован — на аккаунт
if (isAuth.value) {
  await navigateTo('/account')
}

// Открываем модальное окно и редиректим на главную
onMounted(() => {
  openSignup()
  navigateTo('/')
})
</script>

<template>
  <div></div>
</template>
