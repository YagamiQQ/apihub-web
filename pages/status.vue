<script setup lang="ts">
import { formatDateTimeRu } from '~/utils/party-report'
const { isAdmin } = useAuth()
useHead({ title: 'Статус сервиса — ApiHub' })
const labels = { UP: 'Сервис доступен', DEGRADED: 'Часть функций недоступна', DOWN: 'Сервис недоступен' }
const { data, pending, refresh } = await useAsyncData('public-status', () =>
  $fetch<{ status: keyof typeof labels | null; checked: string | null }>('/api/monitoring/health'))
</script>

<template>
  <AdminServiceStatus v-if="isAdmin" />
  <section v-else class="container py-12 space-y-5">
    <h1 class="text-3xl font-semibold">Статус сервиса</h1>
    <p v-if="pending" role="status">Загружаем данные…</p>
    <template v-else-if="data?.status">
      <h2 class="text-xl font-semibold">{{ labels[data.status] }}</h2>
      <p>Последняя проверка: {{ formatDateTimeRu(data.checked) }}</p>
    </template>
    <p v-else role="status">Нет подтверждённых данных о доступности сервиса.</p>
    <button class="btn btn--ghost" :disabled="pending" @click="refresh()">Обновить</button>
  </section>
</template>
