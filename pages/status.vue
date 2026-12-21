<script setup lang="ts">
import { formatDateTimeRu } from '~/utils/party-report'
const { isAdmin } = useAuth()
useHead({ title: 'Статус сервиса — ApiHub' })
const labels = { UP: 'Источники доступны', DEGRADED: 'Часть источников недоступна', DOWN: 'Источники недоступны' }
const { data, pending, refresh } = await useAsyncData('public-status', () =>
  $fetch<{ status: keyof typeof labels | null; checked: string | null; updated: string; monitoringUnavailable?: boolean }>('/api/monitoring/health', { cache: 'no-store' }))
</script>

<template>
  <section class="container status-page py-12 space-y-5">
    <h1 class="text-3xl font-semibold">Статус сервиса</h1>
    <div class="availability">
      <div role="status" :aria-busy="pending">
        <h2 :data-state="data?.status">
          <UIcon :name="data?.status === 'UP' ? 'i-lucide-circle-check' : data?.status ? 'i-lucide-triangle-alert' : 'i-lucide-clock'" aria-hidden="true" />
          {{ pending ? 'Обновляем данные…' : data?.status ? labels[data.status] : 'Нет данных о доступности' }}
        </h2>
        <p v-if="data?.checked">Последняя проверка источников: {{ formatDateTimeRu(data.checked) }}</p>
        <p v-else-if="!pending && data?.monitoringUnavailable">Мониторинг временно недоступен. Состояние источников неизвестно.</p>
        <p v-else-if="!pending">Не удалось получить результаты проверки. Попробуйте обновить страницу позже.</p>
        <p v-if="data?.updated">Запрос статуса: {{ formatDateTimeRu(data.updated) }}</p>
      </div>
      <button class="btn btn--ghost" :disabled="pending" @click="refresh()">
        <UIcon name="i-lucide-refresh-cw" aria-hidden="true" />Обновить
      </button>
    </div>
    <p>Если возникла ошибка, напишите в поддержку: <a href="mailto:support@apihub.ru">support@apihub.ru</a></p>
    <NuxtLink v-if="isAdmin" no-prefetch to="/admin/status">Диагностика для администратора</NuxtLink>
  </section>
</template>

<style scoped>
.status-page { max-width: 944px; overflow-wrap: anywhere }
.availability { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:20px; background:white; padding:clamp(16px, 3vw, 32px); border:1px solid var(--line); border-radius:12px }
.availability > div { flex:1 1 420px; min-width:0 }
h2 { display:flex; gap:10px; align-items:center; font-size:20px; line-height:1.3; margin-bottom:12px }
h2 .iconify { flex:none; font-size:24px; color:var(--text-mute) }
h2[data-state="UP"] .iconify { color:var(--ok) }
h2[data-state="DOWN"] .iconify { color:var(--bad) }
h2[data-state="DEGRADED"] .iconify { color:var(--warn) }
p { color:var(--text-soft); font-size:15px; margin-top:6px }
a { display:inline-flex; align-items:center; min-height:44px; color:var(--brand); text-decoration:underline }
.btn { min-height:44px }
</style>
