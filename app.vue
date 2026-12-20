<script setup lang="ts">
const route = useRoute()
useHead(() => ({
  meta: /^\/(account|admin|monitoring|login|signup|reset-password|design-system)(\/|$)/i.test(route.path)
    ? [{ name: 'robots', content: 'noindex,nofollow' }]
    : [],
}))
</script>

<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <AuthModal />
    <PaywallModal />
  </UApp>
</template>
