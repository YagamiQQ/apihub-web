<script setup lang="ts">
useHead({ title: 'Вход — API Hub' })

const { openLogin } = useAuthModal()
const { isAuth } = useAuth()

// Если уже авторизован — на аккаунт
if (isAuth.value) {
  await navigateTo('/account')
}

// Открываем модальное окно и редиректим на главную
onMounted(() => {
  openLogin()
  navigateTo('/')
})
</script>

<template>
  <div></div>
</template>
