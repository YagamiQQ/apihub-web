<script setup lang="ts">
const { api } = useApi()
const { accessToken, expire } = useAuth()
const orders = ref<Array<Record<string, any>>>([])
const loading = ref(true)
const error = ref('')
const busy = ref('')
const actionMessage = ref('')
const actionError = ref('')
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' })
const statusNames: Record<string, string> = {
  CREATED: 'Создан',
  INVOICE_ISSUED: 'Счёт выставлен',
  PAID: 'Оплачен',
  CANCELLED: 'Отменён',
  REFUNDED: 'Возврат',
  EXPIRED: 'Истёк',
}
let seq = 0
function dateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
async function load() {
  const token = accessToken.value
  if (!token) { loading.value = false; return }
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const data = await api<any>('/api/v1/account/orders', { cache: 'no-store' })
    if (current !== seq || token !== accessToken.value) return
    const list = data?.orders ?? data?.data?.orders
    if (!Array.isArray(list)) throw new Error()
    orders.value = list
  } catch (e: any) {
    if (current !== seq) return
    if (e?.response?.status === 401) { expire(); return }
    error.value = e?.response?.status === 403 ? 'Нет доступа к заказам.' : 'Не удалось загрузить заказы.'
  } finally {
    if (current === seq) loading.value = false
  }
}
async function cancel(order: Record<string, any>) {
  if (busy.value) return
  busy.value = order.orderId
  actionMessage.value = ''
  actionError.value = ''
  try {
    await api(`/api/v1/account/orders/${encodeURIComponent(order.orderId)}/cancel`, {
      method: 'POST',
      body: { reason: 'Отменён пользователем в кабинете' },
    })
    actionMessage.value = `Заказ ${order.invoiceNumber || order.orderId} отменён.`
    await load()
  } catch (e: any) {
    if (e?.response?.status === 401) { expire(); return }
    actionError.value = 'Не удалось отменить заказ. Обновите страницу и повторите попытку.'
  } finally {
    busy.value = ''
  }
}
watch(accessToken, token => { seq++; orders.value = []; if (token) void load(); else loading.value = false }, { flush: 'sync' })
onMounted(() => { if (accessToken.value) void load(); else loading.value = false })
</script>

<template>
  <section class="space-y-3">
    <h3 class="font-semibold">Заказы и счета</h3>
    <p v-if="loading" role="status">Загружаем заказы…</p>
    <div v-else-if="error" role="alert">{{ error }} <button type="button" class="btn btn--ghost" @click="load">Повторить</button></div>
    <p v-else-if="!orders.length">Заказов пока нет. <NuxtLink class="underline" to="/pricing">Перейти к тарифам</NuxtLink></p>
    <template v-else>
      <p v-if="actionMessage" role="status" class="text-sm">{{ actionMessage }}</p>
      <p v-if="actionError" role="alert" class="text-sm">{{ actionError }}</p>
      <ul class="divide-y divide-slate-200">
        <li v-for="order in orders" :key="order.orderId" class="py-3 space-y-1">
          <div class="flex flex-wrap justify-between gap-2">
            <strong class="break-all">{{ order.invoiceNumber || order.orderId }}</strong>
            <span>{{ statusNames[order.status] || order.status || 'Статус не указан' }}</span>
          </div>
          <p class="text-sm tabular-nums">
            {{ order.sku }} · {{ order.period }} · проверок: {{ order.checks }} ·
            {{ money.format(Number(order.totalAmount ?? 0)) }} · {{ dateTime(order.createdAt) }}
          </p>
          <p v-if="order.expiresAt && order.status === 'INVOICE_ISSUED'" class="text-sm">
            Счёт действителен до {{ dateTime(order.expiresAt) }}
          </p>
          <button
            v-if="order.status === 'INVOICE_ISSUED' || order.status === 'CREATED'"
            type="button"
            class="btn btn--ghost"
            :disabled="busy === order.orderId"
            :aria-label="`Отменить заказ ${order.invoiceNumber || order.orderId}`"
            @click="cancel(order)"
          >{{ busy === order.orderId ? 'Отменяем…' : 'Отменить заказ' }}</button>
        </li>
      </ul>
    </template>
  </section>
</template>
