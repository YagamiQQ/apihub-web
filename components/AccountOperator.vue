<script setup lang="ts">
import { formatDateTimeRu } from '~/utils/party-report'
const { accessToken, isAdmin } = useAuth()
const { request, run, error, busy } = useWorkspace()
const rights = ref<string[]>([])
const can = (permission: string) => rights.value.includes(permission)
onMounted(async () => {
  const token = accessToken.value
  if (!token) return
  try {
    const me = await $fetch<{permissions:string[]}>('/api/v1/operator/me', { cache:'no-store', retry:0, headers:{Authorization:`Bearer ${token}`} })
    if (accessToken.value === token && Array.isArray(me.permissions)) rights.value = me.permissions
  } catch { /* Профиль остаётся доступен при отсутствии роли. */ }
})
const screens = [
  ['status:read','status','Очереди'], ['sources:read','sources/status','Поставки'],
  ['notifications:manage','notifications/errors','Ошибки доставки'], ['orders:reconcile','orders/reconcile','Сверка заказов'],
  ['audit:read','audit','Журнал действий'],
] as const
const tasks = { msp:'Реестр МСП', paytax:'Уплаченные налоги', snr:'Спецрежимы', sshr:'Численность', debtam:'Задолженность', revexp:'Доходы и расходы' }
const task = ref('msp')
const active = ref('')
const data = ref<any>()
const order = ref('')
const reason = ref('')
const comment = ref('')
const notice = ref('')
const target = ref('')
const role = ref('SUPPORT')
let last = ''
let idempotencyKey = ''
function view(path: string) {
  run(async () => {
    data.value = null
    active.value = path
    notice.value = ''
    data.value = await request(`operator/${path}`)
  })
}
function mutate(path: string, label: string, extra: Record<string,string> = {}) {
  if (!reason.value || !comment.value || !confirm(`${label}? Действие будет записано в журнал.`)) return
  const body = { reasonCode: reason.value, comment: comment.value, ...extra }
  const fingerprint = JSON.stringify([path,body])
  if (last !== fingerprint) {
    last = fingerprint
    idempotencyKey = crypto.randomUUID()
  }
  run(async () => {
    notice.value = ''
    await request(`operator/${path}`, 'POST', { ...body, idempotencyKey })
    last = ''
    reason.value = comment.value = ''
    notice.value = 'Запрос принят. Проверьте результат в журнале действий.'
    data.value = null
  })
}
const ready = computed(() => /^[A-Za-z0-9_.-]{1,64}$/.test(reason.value) && !!comment.value)
</script>
<template>
  <section v-if="rights.length || isAdmin" class="space-y-3 break-words">
    <h3 class="font-semibold">Рабочее место оператора</h3>
    <NuxtLink v-if="isAdmin || can('corrections:manage')" to="/admin/corrections" class="btn btn--ghost">Администрирование обращений</NuxtLink>
    <fieldset v-if="rights.length" :disabled="busy" class="min-w-0 space-y-3">
      <div class="flex flex-wrap gap-2">
        <template v-for="[permission,path,label] in screens" :key="path">
          <button v-if="can(permission)" class="btn btn--ghost" :aria-pressed="active === path" @click="view(path)">{{ label }}</button>
        </template>
      </div>
      <form v-if="can('orders:reconcile')" class="flex flex-wrap gap-2" @submit.prevent="view(`orders/${encodeURIComponent(order)}`)">
        <input v-model.trim="order" required pattern="[a-zA-Z0-9_\-]+" aria-label="Номер заказа" placeholder="Номер заказа">
        <button class="btn btn--ghost">Открыть заказ</button>
      </form>
      <p v-if="busy" role="status">Выполняем запрос…</p>
      <p v-if="error" role="alert" class="text-red-800">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <div v-if="data" class="border-y py-3 space-y-2">
        <p v-if="data.gateway">Резервов: {{ data.gateway.reservedPartyOperations }} · Писем в очереди: {{ data.gateway.pendingNotifications }} · Ошибок: {{ data.gateway.failedNotifications }} · Исчерпано попыток: {{ data.gateway.deadLetterNotifications }}</p>
        <template v-if="data.sources">
          <p>Проверено: {{ formatDateTimeRu(data.checkedAt) }} · Загружено: {{ data.loadedCount }} из {{ data.sourceCount }} · Ошибок: {{ data.errorCount }}</p>
          <p v-for="s in data.sources" :key="s.source">{{ s.source }} · {{ !s.enabled ? 'Отключён' : s.available ? 'Доступен' : 'Недоступен' }} · Последний успех: {{ formatDateTimeRu(s.lastSuccessAt) }} · Записей: {{ s.recordCount }} · В поиске: {{ s.esAvailable ? s.esRecordCount : 'нет данных' }}</p>
        </template>
        <p v-if="data.errors">Ошибок доставки: {{ data.total }}</p>
        <p v-if="data.mismatches">Оплачено: {{ data.paidAmount }} ₽ · Возвраты: {{ data.refundedAmount }} ₽ · Расхождений: {{ data.mismatches.length }}</p>
        <p v-for="item in data.mismatches" :key="item">{{ item }}</p>
        <p v-if="data.orderId">Заказ {{ data.orderId }} · {{ data.totalAmount }} {{ data.currency }} · {{ data.status }}</p>
        <p v-if="data.events && !data.events.length">В журнале нет записей.</p>
        <p v-for="event in data.events" :key="event.id">{{ formatDateTimeRu(event.createdAt) }} · {{ event.actorRole }} № {{ event.actorUserId }} · {{ event.action }} · {{ event.target }} · {{ event.reasonCode }} · {{ event.outcome }}</p>
      </div>
      <details>
        <summary class="cursor-pointer font-semibold py-3">Действия с указанием основания</summary>
        <div class="space-y-3">
          <label class="block">Код основания (латиница, цифры, точка, дефис или подчёркивание)<input v-model.trim="reason" maxlength="64" class="block w-full" required :aria-invalid="!!reason && !/^[A-Za-z0-9_.-]+$/.test(reason)"></label>
          <label class="block">Комментарий без персональных данных<textarea v-model.trim="comment" maxlength="2000" required class="block w-full"></textarea></label>
          <div v-if="can('tasks:retry')" class="flex flex-wrap gap-2">
            <select v-model="task" aria-label="Задача поставки"><option v-for="(label,key) in tasks" :key="key" :value="key">{{ label }}</option></select>
            <button class="btn btn--ghost" :disabled="!ready" @click="mutate('tasks/retry',`Повторить поставку ${task}`,{ task })">Повторить задачу</button>
          </div>
          <button v-if="can('orders:refund') && data?.orderId && data.status === 'PAID'" class="btn btn--ghost" :disabled="!ready" @click="mutate(`orders/${encodeURIComponent(data.orderId)}/refund`,`Вернуть ${data.totalAmount} ₽ по заказу ${data.orderId}`)">Вернуть оплату</button>
          <template v-if="can('notifications:manage')">
            <div v-for="row in data?.errors" :key="row.id">№ {{ row.id }} · {{ formatDateTimeRu(row.createdAt) }} · Попыток: {{ row.attempts }}
              <button class="btn btn--ghost" :disabled="!ready" @click="mutate(`notifications/dead-letters/${row.id}/requeue`,`Повторить отправку № ${row.id}`)">Вернуть в очередь</button>
            </div>
          </template>
          <div v-if="can('roles:assign')" class="flex flex-wrap gap-2">
            <p class="w-full text-sm">При смене роли в журнал попадёт изменение роли. Основание и комментарий сохраните отдельно в заявке: сервис их для этой операции не записывает.</p>
            <input v-model.trim="target" inputmode="numeric" placeholder="Номер пользователя" aria-label="Номер пользователя">
            <select v-model="role" aria-label="Роль"><option value="SUPPORT">Поддержка</option><option value="SUPPLY">Поставки</option><option value="FINANCE">Финансы</option><option value="">Снять роль</option></select>
            <button class="btn btn--ghost" :disabled="!ready || !/^[1-9]\d*$/.test(target)" @click="mutate(`users/${target}/role`,`Изменить роль пользователя № ${target}: ${role || 'снять роль'}`,{ role })">Изменить роль</button>
          </div>
        </div>
      </details>
    </fieldset>
  </section>
</template>
<style scoped>
input,select,textarea { min-height:44px; min-width:0; max-width:100%; padding:8px; border:1px solid var(--line); border-radius:8px }
button[aria-pressed=true] { border-color:currentColor }
</style>
