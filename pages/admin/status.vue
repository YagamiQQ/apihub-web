<script setup lang="ts">
definePageMeta({ middleware: 'admin' })
useHead({ meta: [{ name: 'robots', content: 'noindex,nofollow' }] })
</script>

<template>
  <AdminServiceStatus />
</template>
